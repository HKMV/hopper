// Package workspace binds Hopper features to the shared TSX workspace.
package workspace

import (
	"context"
	"database/sql"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/brand"
	"github.com/HKMV/hopper/internal/workspace/backup"
	"github.com/HKMV/hopper/internal/workspace/capture"
	"github.com/HKMV/hopper/internal/workspace/dispatch"
	"github.com/HKMV/hopper/internal/workspace/history"
	"github.com/HKMV/hopper/internal/workspace/reports"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/studio"
	"github.com/HKMV/hopper/internal/workspace/tasks"
	"github.com/HKMV/hopper/internal/workspace/views"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

type preferences store.Preferences

// Workspace exposes the feature methods as one native class per application scope.
type Workspace struct {
	*tasks.Tasks
	*views.Views
	*dispatch.Assignments
	*backup.Backups
	*reports.Reports
	*studio.Studio
	history.History
	*capture.Hotkey
	// Preserve the existing native method set without exporting Session write helpers.
	*sql.DB
	db         *store.Session
	scope      *core.Scope
	updateIcon func(string)
}

func init() {
	tsx.RegisterClass("hopper/native", "Workspace", tsx.Class[Workspace]{New: openWorkspace})
}

func openWorkspace(cx *core.Scope) *Workspace {
	db := new(store.Session)
	requests := new(assistant.Requests)
	w := &Workspace{
		db:          db,
		scope:       cx,
		updateIcon:  brand.Bind(cx),
		Tasks:       tasks.New(db, requests),
		Views:       views.New(db),
		Assignments: dispatch.New(db),
		Backups:     backup.New(db, backup.NewLocal(cx)),
		Reports:     reports.New(db, requests),
		Studio:      studio.New(db, requests, cx.DataDir(), cx.Secrets()),
		Hotkey:      capture.New(cx, db),
	}
	cx.Cleanup(func() {
		w.CancelAI()
		db.Writer.Lock()
		defer db.Writer.Unlock()
		if db.DB != nil {
			db.Close()
		}
	})
	return w
}

// Load and all durable writes must run outside synchronous JavaScript callbacks.
func (w *Workspace) Load(_ context.Context) bool {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	err := w.db.Open(w.scope, func(p store.ModelPreferences) store.ModelPreferences { return studio.Credentials(w.Studio, p) })
	if err != nil {
		return false
	}
	w.DB = w.db.DB
	w.updateIcon(w.Preferences().Logo)
	return true
}

func (w *Workspace) Preferences() preferences { return preferences(w.db.Snapshot().Prefs) }

func (w *Workspace) Configure(_ context.Context, p preferences) bool {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	previous := w.Preferences().Logo
	if w.db.SavePreferences(store.Preferences(p)) != nil {
		return false
	}
	if previous != p.Logo {
		w.updateIcon(p.Logo)
	}
	return true
}
