package tasks

import (
	"context"

	"github.com/HKMV/hopper/internal/workspace/store"
)

type entry struct {
	Name        string
	ModuleCount int
	Count       int
}

// Directory counts references across the whole workspace, including completed tasks.
func (w *Tasks) Directory(kind, project string) []entry {
	data := w.db.Current()
	counts := make(map[string]int)
	for _, task := range data.Tasks {
		counts[store.LinkedName(task, kind, project)]++
	}
	names := data.Names(kind, project)
	rows := make([]entry, 0, len(names))
	for _, name := range names {
		row := entry{Name: name, Count: counts[name]}
		if kind == "project" {
			row.ModuleCount = len(data.Modules[name])
		}
		rows = append(rows, row)
	}
	return rows
}

// ChangeName adds, renames or removes an unused entry. The previous snapshot
// remains intact if validation or the single storage write fails.
func (w *Tasks) ChangeName(_ context.Context, kind, project, oldName, newName string, remove bool) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return "storage.error"
	}
	next, key := w.db.Current().ChangeName(kind, project, oldName, newName, remove)
	if key != "" {
		return key
	}
	if w.db.SaveRecords(next) != nil {
		return "storage.writeError"
	}
	return ""
}
