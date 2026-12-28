// Package workspace binds the persisted Hopper workspace to TSX.
package workspace

import (
	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

type preferences struct {
	Theme, Language, Mode string
	NoShortcut            bool
}

// Workspace owns the persisted task list and display preferences for one app scope.
type Workspace struct {
	capture *capture
	tasks   *core.Persisted[[]planner.Task]
	prefs   *core.Persisted[preferences]
}

func init() {
	tsx.RegisterClass("hopper/native", "Workspace", tsx.Class[Workspace]{New: openWorkspace})
}

func openWorkspace(cx *core.Scope) *Workspace {
	opt := core.PersistOptions{Version: 1}
	w := &Workspace{
		capture: newCapture(cx),
		tasks:   core.NewPersisted(cx, "hopper.tasks", []planner.Task{}, opt),
		prefs:   core.NewPersisted(cx, "hopper.preferences", preferences{}, opt),
	}
	w.capture.enable(!w.Preferences().NoShortcut)
	return w
}

func (w *Workspace) Preferences() preferences { return w.prefs.GetUntracked() }

func (w *Workspace) Configure(p preferences) bool {
	if w.prefs.Err() != nil || w.prefs.Set(p) != nil {
		return false
	}
	w.capture.enable(!p.NoShortcut)
	return true
}
