package workspace

import (
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Store names and tasks together so a rename updates all references in one write.
type records struct {
	Tasks            []planner.Task
	Projects, People []string
}

type entry struct {
	Name  string
	Count int
}

func includeName(names []string, name string) []string {
	name = strings.TrimSpace(name)
	if name == "" || slices.Contains(names, name) {
		return names
	}
	return append(slices.Clone(names), name)
}

// Both manual entry and quick capture can introduce new names.
func (r *records) remember(project, owner string) {
	r.Projects = includeName(r.Projects, project)
	r.People = includeName(r.People, owner)
}

func (r records) names(kind string) []string {
	if kind == "project" {
		return r.Projects
	}
	return r.People
}

func linkedName(t planner.Task, kind string) string {
	if kind == "project" {
		return t.Project
	}
	return t.Owner
}

// Directory counts references across the whole workspace, including completed tasks.
func (w *Workspace) Directory(kind string) []entry {
	data := w.records.GetUntracked()
	counts := make(map[string]int)
	for _, task := range data.Tasks {
		counts[linkedName(task, kind)]++
	}
	names := data.names(kind)
	rows := make([]entry, 0, len(names))
	for _, name := range names {
		rows = append(rows, entry{Name: name, Count: counts[name]})
	}
	return rows
}

func (r records) changeName(kind, oldName, newName string, remove bool) (records, string) {
	if kind != "person" && kind != "project" {
		return r, "directory.missing"
	}
	name := strings.TrimSpace(newName)
	names := r.names(kind)
	index := slices.Index(names, oldName)
	if (remove || oldName != "") && index < 0 {
		return r, "directory.missing"
	}
	if !remove {
		if name == "" {
			return r, "directory.required"
		}
		if strings.ContainsAny(name, "\r\n") {
			return r, "directory.invalid"
		}
		if slices.Contains(names, name) && name != oldName {
			return r, "directory.duplicate"
		}
	}
	names = slices.Clone(names)
	switch {
	case remove:
		for _, task := range r.Tasks {
			if linkedName(task, kind) == oldName {
				return r, "directory.inUse"
			}
		}
		names = slices.Delete(names, index, index+1)
	case oldName == "":
		names = append(names, name)
	default:
		names[index] = name
		r.Tasks = slices.Clone(r.Tasks)
		for i, task := range r.Tasks {
			if linkedName(task, kind) != oldName {
				continue
			}
			if kind == "project" {
				r.Tasks[i].Project = name
			} else {
				r.Tasks[i].Owner = name
			}
		}
	}
	if kind == "project" {
		r.Projects = names
	} else {
		r.People = names
	}
	return r, ""
}

// ChangeName adds, renames or removes an unused entry. The previous snapshot
// remains intact if validation or the single storage write fails.
func (w *Workspace) ChangeName(kind, oldName, newName string, remove bool) string {
	if w.records.Err() != nil {
		return "storage.error"
	}
	next, key := w.records.GetUntracked().changeName(kind, oldName, newName, remove)
	if key != "" {
		return key
	}
	if w.records.Set(next) != nil {
		return "storage.writeError"
	}
	return ""
}
