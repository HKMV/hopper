// Package studio manages model settings, provider access and reviewed design suggestions.
package studio

import (
	"context"
	"encoding/json"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/nsgo-dev/nsgo/core"
)

type Studio struct {
	db       *store.Session
	requests *assistant.Requests
	dir      string
	secrets  core.Secrets
}

func New(db *store.Session, requests *assistant.Requests, dir string, secrets core.Secrets) *Studio {
	return &Studio{db: db, requests: requests, dir: dir, secrets: secrets}
}

func (w *Studio) CancelAI() { w.requests.Cancel() }

type modelPreferences store.ModelPreferences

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

// Bind saved credentials to the exact endpoint, including its gateway path.
func (p modelPreferences) credential() string {
	if p.Secret == "" {
		return ""
	}
	b, _ := json.Marshal([2]string{p.Endpoint, p.Secret})
	return string(b)
}

// Credentials reads only the key stored for the configured endpoint.
func Credentials(w *Studio, p store.ModelPreferences) store.ModelPreferences {
	raw, err := assistant.ReadKey(w.dir, w.secrets)
	p.Secret = ""
	p.CredentialError = err != nil
	var pair [2]string
	if err == nil && json.Unmarshal([]byte(raw), &pair) == nil && pair[0] == p.Endpoint {
		p.Secret = pair[1]
	}
	return p
}

func (w *Studio) AiSettings() aiOptions {
	p := modelPreferences(w.db.Snapshot().AI)
	return aiOptions{CredentialError: p.CredentialError, Enabled: p.Enabled, Endpoint: p.Endpoint, Model: p.Model, Models: slices.Clone(p.Models), HasKey: p.Secret != "", PersistentKey: assistant.PersistentKey}
}

func (p modelPreferences) connection(endpoint, key string, clear bool) assistant.Config {
	endpoint = strings.TrimRight(strings.TrimSpace(endpoint), "/")
	if key == "" && !clear && endpoint == p.Endpoint {
		key = p.Secret
	}
	return assistant.Config{Endpoint: endpoint, Key: strings.TrimSpace(key)}
}

func (w *Studio) SaveAI(_ context.Context, change aiChange) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	old := modelPreferences(w.db.Snapshot().AI)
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
	if (changed || old.CredentialError) && assistant.WriteKey(w.dir, next.credential(), w.secrets) != nil {
		return "ai.secret"
	}
	if err := w.db.SaveModel(store.ModelPreferences(next)); err != nil {
		if changed {
			_ = assistant.WriteKey(w.dir, old.credential(), w.secrets)
		}
		return "storage.writeError"
	}
	return ""
}

type discovery struct {
	Models []string
	Error  string
}

func (w *Studio) Discover(parent context.Context, endpoint, key string, clear bool) discovery {
	ctx, done := w.requests.Begin(parent)
	defer done()
	config := modelPreferences(w.db.Snapshot().AI)
	if config.CredentialError && key == "" && !clear {
		return discovery{Error: "ai.secret"}
	}
	models, err := assistant.Models(ctx, config.connection(endpoint, key, clear))
	if err != nil {
		return discovery{Error: err.Error()}
	}
	return discovery{Models: models}
}
