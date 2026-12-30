package store

import (
	"maps"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Store names and tasks together so a rename updates all references in one write.
type Records struct {
	Tasks            []planner.Task
	Projects, People []string
	Modules          map[string][]string
}

func IncludeName(names []string, name string) []string {
	name = strings.TrimSpace(name)
	if name == "" || slices.Contains(names, name) {
		return names
	}
	return append(slices.Clone(names), name)
}

// Both manual entry and quick capture can introduce new names.
func (r *Records) Remember(task planner.Task) {
	project := strings.TrimSpace(task.Project)
	r.Projects = IncludeName(r.Projects, project)
	r.People = IncludeName(r.People, task.Owner)
	if project == "" || strings.TrimSpace(task.Module) == "" {
		return
	}
	names := r.Modules[project]
	if updated := IncludeName(names, task.Module); len(updated) != len(names) {
		r.setModules(project, updated)
	}
}

// Clone the map before changing a project so failed writes leave the prior snapshot intact.
func (r *Records) setModules(project string, names []string) {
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

func (r Records) Names(kind, project string) []string {
	if kind == "module" {
		return r.Modules[project]
	}
	if kind == "project" {
		return r.Projects
	}
	return r.People
}

func LinkedName(t planner.Task, kind, project string) string {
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

func (r Records) ChangeName(kind, project, oldName, newName string, remove bool) (Records, string) {
	if kind != "person" && kind != "project" && !(kind == "module" && slices.Contains(r.Projects, project)) {
		return r, "directory.missing"
	}
	name := strings.TrimSpace(newName)
	names := r.Names(kind, project)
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
			if LinkedName(task, kind, project) == oldName {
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
			if LinkedName(task, kind, project) != oldName {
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
