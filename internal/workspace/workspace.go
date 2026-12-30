// Package workspace binds the persisted Hopper workspace to TSX.
package workspace

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"

	"github.com/HKMV/hopper/internal/brand"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

type preferences struct {
	Theme, Language, Mode, Logo string
	NoShortcut                  bool
}

// Workspace owns the persisted task list and display preferences for one app scope.
type Workspace struct {
	backups        localBackups
	restore        *restorePlan // protected by writer
	requests       aiRequests
	updateIcon     func(string)
	capture        *capture
	secrets        core.Secrets
	scope          *core.Scope
	writer         sync.Mutex
	undoAssignment *assignmentSnapshot
	*database
}

func init() {
	tsx.RegisterClass("hopper/native", "Workspace", tsx.Class[Workspace]{New: openWorkspace})
}

func openWorkspace(cx *core.Scope) *Workspace {
	w := &Workspace{backups: newLocalBackups(cx), updateIcon: brand.Bind(cx), capture: newCapture(cx), scope: cx, secrets: cx.Secrets()}
	cx.Cleanup(func() {
		w.CancelAI()
		w.writer.Lock()
		defer w.writer.Unlock()
		if w.database != nil && w.DB != nil {
			w.DB.Close()
		}
	})
	return w
}

// Load and all durable writes must run outside synchronous JavaScript callbacks.
func (w *Workspace) Load(_ context.Context) bool {
	w.writer.Lock()
	defer w.writer.Unlock()
	db, err := openDatabase(w.scope)
	if err != nil {
		db = &database{err: err}
	}
	w.database = db
	if err == nil {
		w.loadKey()
	}
	if err == nil {
		w.updateIcon(db.prefs.Logo)
	}
	return err == nil
}

func (w *Workspace) ApplyShortcut() { w.capture.enable(!w.Preferences().NoShortcut) }

func (w *Workspace) Preferences() preferences { w.mu.RLock(); defer w.mu.RUnlock(); return w.prefs }

func (w *Workspace) Configure(_ context.Context, p preferences) bool {
	w.writer.Lock()
	defer w.writer.Unlock()
	previous := w.Preferences().Logo
	if w.savePreferences(p) != nil {
		return false
	}
	if previous != p.Logo {
		w.updateIcon(p.Logo)
	}
	return true
}

// Version 1 stored a task array. Version 2 added independent projects and people.
// Import existing module names without losing entries that have no tasks yet.
func migrateTasks(version int, data json.RawMessage) (json.RawMessage, error) {
	var r records
	var target any
	switch version {
	case 1:
		target = &r.Tasks
	case 2:
		target = &r
	default:
		return nil, fmt.Errorf("unsupported task version %d", version)
	}
	if err := json.Unmarshal(data, target); err != nil {
		return nil, err
	}
	for _, task := range r.Tasks {
		r.remember(task)
	}
	return json.Marshal(r)
}
