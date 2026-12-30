package workspace

import (
	"context"
	"encoding/json"
	"math"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/HKMV/hopper/internal/assistant"
)

// The key is excluded from both the workspace database and the TSX read model.
type modelPreferences struct {
	Enabled         bool
	Endpoint, Model string
	Models          []string
	Secret          string `json:"-"`
	CredentialError bool   `json:"-"`
}

type aiOptions struct {
	Enabled, HasKey, PersistentKey, CredentialError bool
	Endpoint, Model                                 string
	Models                                          []string
}

type aiChange struct {
	Endpoint, Model, Key string
	Models               []string
	Enabled, Clear       bool
}

type aiRequests struct {
	mu     sync.Mutex
	cancel context.CancelFunc
	serial uint64
}

func (w *Workspace) beginAI(parent context.Context) (context.Context, func()) {
	a := &w.requests
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
	ctx, cancel := context.WithCancel(parent)
	a.cancel = cancel
	a.serial++
	id := a.serial
	return ctx, func() {
		cancel()
		a.mu.Lock()
		defer a.mu.Unlock()
		if id == a.serial {
			a.cancel = nil
		}
	}
}

func (w *Workspace) CancelAI() {
	a := &w.requests
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
}

// Bind saved credentials to the exact endpoint, including its gateway path.
func (p modelPreferences) credential() string {
	if p.Secret == "" {
		return ""
	}
	b, _ := json.Marshal([2]string{p.Endpoint, p.Secret})
	return string(b)
}
func (w *Workspace) loadKey() {
	raw, err := assistant.ReadKey(w.scope.DataDir(), w.secrets)
	w.ai.Secret = ""
	w.ai.CredentialError = err != nil
	var pair [2]string
	if err == nil && json.Unmarshal([]byte(raw), &pair) == nil && pair[0] == w.ai.Endpoint {
		w.ai.Secret = pair[1]
	}
}
func (w *Workspace) modelConfig() modelPreferences {
	w.mu.RLock()
	defer w.mu.RUnlock()
	return w.ai
}
func (w *Workspace) AiSettings() aiOptions {
	p := w.modelConfig()
	return aiOptions{CredentialError: p.CredentialError, Enabled: p.Enabled, Endpoint: p.Endpoint, Model: p.Model, Models: slices.Clone(p.Models), HasKey: p.Secret != "", PersistentKey: assistant.PersistentKey}
}
func (p modelPreferences) connection(endpoint, key string, clear bool) assistant.Config {
	endpoint = strings.TrimRight(strings.TrimSpace(endpoint), "/")
	if key == "" && !clear && endpoint == p.Endpoint {
		key = p.Secret
	}
	return assistant.Config{Endpoint: endpoint, Key: strings.TrimSpace(key)}
}
func (w *Workspace) SaveAI(_ context.Context, change aiChange) string {
	w.writer.Lock()
	defer w.writer.Unlock()
	old := w.modelConfig()
	if old.CredentialError && change.Key == "" && !change.Clear {
		return "ai.secret"
	}
	c := old.connection(change.Endpoint, change.Key, change.Clear)
	c.Enabled, c.Model = change.Enabled, strings.TrimSpace(change.Model)
	if err := assistant.Validate(c); err != nil {
		return err.Error()
	}
	next := modelPreferences{Endpoint: c.Endpoint, Enabled: c.Enabled, Model: c.Model, Secret: c.Key}
	for _, name := range append(slices.Clone(change.Models), c.Model) {
		name = strings.TrimSpace(name)
		if name != "" && !slices.Contains(next.Models, name) {
			next.Models = append(next.Models, name)
		}
	}
	changed := old.credential() != next.credential()
	if (changed || old.CredentialError) && assistant.WriteKey(w.scope.DataDir(), next.credential(), w.secrets) != nil {
		return "ai.secret"
	}
	if err := w.saveAll(w.data, w.prefs, next); err != nil {
		if changed {
			_ = assistant.WriteKey(w.scope.DataDir(), old.credential(), w.secrets)
		}
		return "storage.writeError"
	}
	return ""
}

type discovery struct {
	Models []string
	Error  string
}

func (w *Workspace) Discover(parent context.Context, endpoint, key string, clear bool) discovery {
	ctx, done := w.beginAI(parent)
	defer done()
	config := w.modelConfig()
	if config.CredentialError && key == "" && !clear {
		return discovery{Error: "ai.secret"}
	}
	models, err := assistant.Models(ctx, config.connection(endpoint, key, clear))
	if err != nil {
		return discovery{Error: err.Error()}
	}
	return discovery{Models: models}
}

type proposal struct {
	Error, Body, Spec string
	Questions         []string
	Fields            []suggestedField
}
type suggestedField struct{ Name, Value, Quote string }

type requestData struct {
	Kind, Language, Requirements, Context, Answers, Previous, Instruction, PreviousSpec, Rule string
	Directory                                                                                 bool
}

// Build an explicit allowlist. Never serialize the full draft, other task text,
// capture source, provider secrets or unselected project files into the prompt.
func (w *Workspace) DesignPayload(d draft, r requestData) string {
	data := w.current()
	input := map[string]any{
		"text":         d.Text,
		"title":        d.Headline,
		"project":      d.Project,
		"module":       d.Module,
		"owner":        d.Owner,
		"days":         d.Days,
		"plan":         d.Plan,
		"today":        time.Now().Format(time.DateOnly),
		"context":      r.Context,
		"answers":      r.Answers,
		"requirements": r.Requirements,
		"previous":     r.Previous,
		"instruction":  r.Instruction,
		"language":     r.Language,
	}
	if r.Rule != "" {
		input["reviseOnly"] = r.Rule
	}
	if r.Kind == "ui" && assistant.ValidSpec(r.PreviousSpec) {
		input["previousSpec"] = json.RawMessage(r.PreviousSpec)
	}
	if r.Directory && r.Kind == "requirements" {
		input["projects"], input["modules"], input["people"] = data.Projects, data.Modules, data.People
	}
	raw, err := json.Marshal(input)
	if err != nil || len(raw) > 160<<10 {
		return ""
	}
	return string(raw)
}

func (w *Workspace) GenerateDesign(parent context.Context, d draft, r requestData) proposal {
	p := w.modelConfig()
	if p.CredentialError {
		return proposal{Error: "ai.secret"}
	}
	if !p.Enabled || p.Model == "" {
		return proposal{Error: "ai.disabled"}
	}
	system := assistant.Prompt(r.Kind)
	if system == "" || strings.TrimSpace(d.Text) == "" {
		return proposal{Error: "ai.invalid"}
	}
	if r.Kind != "requirements" && strings.TrimSpace(r.Requirements) == "" {
		return proposal{Error: "ai.baseline"}
	}
	if r.Rule != "" {
		if !slices.Contains(assistant.ChangedRules("", r.Previous), r.Rule) {
			return proposal{Error: "flowAI.noChange"}
		}
		system += ` Revise only the rule named by reviseOnly. In body, give its full standalone replacement, beginning with its original R-number. Keep unrelated rules, fields, questions and preview data unchanged.`
	}
	ctx, done := w.beginAI(parent)
	defer done()
	raw := w.DesignPayload(d, r)
	if raw == "" {
		return proposal{Error: "ai.tooLarge"}
	}
	response, err := assistant.Generate(ctx, assistant.Config{Enabled: p.Enabled, Key: p.Secret, Endpoint: p.Endpoint, Model: p.Model}, system, raw)
	if err != nil {
		return proposal{Error: err.Error()}
	}
	if ctx.Err() != nil {
		return proposal{Error: "ai.canceled"}
	}
	suggestion, err := assistant.Parse(r.Kind, response)
	if err != nil {
		return proposal{Error: "ai.invalid"}
	}
	if r.Kind != "requirements" && !assistant.KnownRules(r.Requirements, suggestion.Body) {
		return proposal{Error: "ai.unknownRule"}
	}
	// Enforce the selected scope locally even if a provider rewrites unrelated
	// rules or tries to change the preview, clarification list or task fields.
	if r.Rule != "" {
		merged := assistant.MergeRule(r.Previous, suggestion.Body, r.Rule)
		if merged == r.Previous {
			return proposal{Error: "flowAI.noChange"}
		}
		return proposal{Body: merged}
	}
	out := proposal{Body: suggestion.Body, Spec: suggestion.Spec, Questions: suggestion.Questions}
	if r.Kind == "requirements" {
		out.Fields = filterFields(w.current(), d, suggestion)
	}
	return out
}

func filterFields(data records, d draft, m assistant.Suggestion) []suggestedField {
	var fields []suggestedField
	add := func(name, current, value string, valid bool) {
		quote := strings.TrimSpace(m.Evidence[name])
		if valid && current == "" && value != "" && quote != "" && strings.Contains(d.Text, quote) {
			fields = append(fields, suggestedField{name, value, quote})
		}
	}
	add("title", d.Headline, m.Title, !strings.ContainsAny(m.Title, "\r\n"))
	project := d.Project
	if project == "" && slices.Contains(data.Projects, m.Project) {
		project = m.Project
	}
	add("project", d.Project, m.Project, slices.Contains(data.Projects, m.Project))
	add("module", d.Module, m.Module, project != "" && slices.Contains(data.Modules[project], m.Module))
	add("owner", d.Owner, m.Owner, slices.Contains(data.People, m.Owner))
	add("plan", d.Plan, m.Plan, !parseDate(m.Plan).IsZero())
	days, err := strconv.ParseFloat(m.Days, 64)
	add("days", d.Days, m.Days, err == nil && days > 0 && days <= 365 && !math.IsInf(days, 0))
	return fields
}

// ValidPreview checks manual edits with the same policy as model output.
func (w *Workspace) ValidPreview(spec string) bool {
	return assistant.ValidSpec(spec)
}

// ChangedRules compares the last reviewed baseline against the current requirements.
func (w *Workspace) ChangedRules(previous, current string) []string {
	return assistant.ChangedRules(previous, current)
}

// MergeRule keeps manual edits outside the selected proposal section.
func (w *Workspace) MergeRule(draft, proposed, id string) string {
	return assistant.MergeRule(draft, proposed, id)
}
