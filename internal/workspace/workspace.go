// Package workspace binds the persisted Hopper workspace to TSX.
package workspace

import (
	"encoding/json"
	"fmt"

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
	records *core.Persisted[records]
	prefs   *core.Persisted[preferences]
}

func init() {
	tsx.RegisterClass("hopper/native", "Workspace", tsx.Class[Workspace]{New: openWorkspace})
}

func openWorkspace(cx *core.Scope) *Workspace {
	opt := core.PersistOptions{Version: 1}
	w := &Workspace{
		capture: newCapture(cx),
		records: core.NewPersisted(cx, "hopper.tasks", records{}, core.PersistOptions{Version: 3, Migrate: migrateTasks}),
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
