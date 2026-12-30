package studio

import (
	"context"
	"encoding/json"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/tasks"
)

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
func (w *Studio) DesignPayload(d tasks.Draft, r requestData) string {
	data := w.db.Current()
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

func (w *Studio) GenerateDesign(parent context.Context, d tasks.Draft, r requestData) proposal {
	p := w.db.Snapshot().AI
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
	ctx, done := w.requests.Begin(parent)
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
		out.Fields = filterFields(w.db.Current(), d, suggestion)
	}
	return out
}

func filterFields(data store.Records, d tasks.Draft, m assistant.Suggestion) []suggestedField {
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
	add("plan", d.Plan, m.Plan, !planner.ParseDate(m.Plan).IsZero())
	days, err := strconv.ParseFloat(m.Days, 64)
	add("days", d.Days, m.Days, err == nil && days > 0 && days <= 365 && !math.IsInf(days, 0))
	return fields
}

// ValidPreview checks manual edits with the same policy as model output.
func (w *Studio) ValidPreview(spec string) bool {
	return assistant.ValidSpec(spec)
}

// ChangedRules compares the last reviewed baseline against the current requirements.
func (w *Studio) ChangedRules(previous, current string) []string {
	return assistant.ChangedRules(previous, current)
}

// MergeRule keeps manual edits outside the selected proposal section.
func (w *Studio) MergeRule(draft, proposed, id string) string {
	return assistant.MergeRule(draft, proposed, id)
}
