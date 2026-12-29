package workspace

import (
	"context"
	"maps"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Store names and tasks together so a rename updates all references in one write.
type records struct {
	Tasks            []planner.Task
	Projects, People []string
	Modules          map[string][]string
}

type entry struct {
	Name        string
	ModuleCount int
	Count       int
}

func includeName(names []string, name string) []string {
	name = strings.TrimSpace(name)
	if name == "" || slices.Contains(names, name) {
		return names
	}
	return append(slices.Clone(names), name)
}

// Both manual entry and quick capture can introduce new names.
func (r *records) remember(task planner.Task) {
	project := strings.TrimSpace(task.Project)
	r.Projects = includeName(r.Projects, project)
	r.People = includeName(r.People, task.Owner)
	if project == "" || strings.TrimSpace(task.Module) == "" {
		return
	}
	names := r.Modules[project]
	if updated := includeName(names, task.Module); len(updated) != len(names) {
		r.setModules(project, updated)
	}
}

// Clone the map before changing a project so failed writes leave the prior snapshot intact.
func (r *records) setModules(project string, names []string) {
	r.Modules = maps.Clone(r.Modules)
	if len(names) == 0 {
		delete(r.Modules, project)
		return
	}
	if r.Modules == nil {
		r.Modules = make(map[string][]string)
	}
	r.Modules[project] = names
}

func (r records) names(kind, project string) []string {
	if kind == "module" {
		return r.Modules[project]
	}
	if kind == "project" {
		return r.Projects
	}
	return r.People
}

func linkedName(t planner.Task, kind, project string) string {
	if kind == "module" {
		if t.Project == project {
			return t.Module
		}
		return ""
	}
	if kind == "project" {
		return t.Project
	}
	return t.Owner
}

// Directory counts references across the whole workspace, including completed tasks.
func (w *Workspace) Directory(kind, project string) []entry {
	data := w.current()
	counts := make(map[string]int)
	for _, task := range data.Tasks {
		counts[linkedName(task, kind, project)]++
	}
	names := data.names(kind, project)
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

func (r records) changeName(kind, project, oldName, newName string, remove bool) (records, string) {
	if kind != "person" && kind != "project" && !(kind == "module" && slices.Contains(r.Projects, project)) {
		return r, "directory.missing"
	}
	name := strings.TrimSpace(newName)
	names := r.names(kind, project)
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
		if kind == "project" && len(r.Modules[oldName]) > 0 {
			return r, "directory.hasModules"
		}
		for _, task := range r.Tasks {
			if linkedName(task, kind, project) == oldName {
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
			if linkedName(task, kind, project) != oldName {
				continue
			}
			if kind == "project" {
				r.Tasks[i].Project = name
			} else if kind == "module" {
				r.Tasks[i].Module = name
			} else {
				r.Tasks[i].Owner = name
			}
		}
	}
	if kind == "project" {
		r.Projects = names
		if oldName != "" && oldName != name && len(r.Modules[oldName]) > 0 {
			r.setModules(name, r.Modules[oldName])
			delete(r.Modules, oldName)
		}
	} else if kind == "module" {
		r.setModules(project, names)
	} else {
		r.People = names
	}
	return r, ""
}

// ChangeName adds, renames or removes an unused entry. The previous snapshot
// remains intact if validation or the single storage write fails.
func (w *Workspace) ChangeName(_ context.Context, kind, project, oldName, newName string, remove bool) string {
	w.writer.Lock()
	defer w.writer.Unlock()
	if w.failed() {
		return "storage.error"
	}
	next, key := w.data.changeName(kind, project, oldName, newName, remove)
	if key != "" {
		return key
	}
	if w.saveRecords(next) != nil {
		return "storage.writeError"
	}
	return ""
}
