// Package tasks handles requirement editing, splitting, directory maintenance and search.
package tasks

import (
	"context"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

type Tasks struct {
	db       *store.Session
	requests *assistant.Requests
}

func New(db *store.Session, requests *assistant.Requests) *Tasks {
	return &Tasks{db: db, requests: requests}
}

// Draft keeps the original TSX name when used in design and assignment methods.
type Draft = draft

type draft struct {
	Children                                         []splitRow
	ParentID                                         int
	Container                                        bool
	Depends, Acceptance, Reference                   string
	Headline, Design                                 string
	ID                                               int
	Text, Project, Module, Owner, Days, Plan, Source string
	SourcePerson                                     string
	Finished                                         bool
}

type result struct {
	Error         string
	ID, Tab, Lane int
	Anchor        string
}

func (w *Tasks) Edit(id int) draft {
	for _, t := range w.db.Current().Tasks {
		if t.ID != id {
			continue
		}
		d := draft{ID: id, ParentID: t.ParentID, Container: t.Container, Depends: t.Depends, Acceptance: t.Acceptance, Reference: t.Reference, Headline: t.Headline, Design: t.Design, Text: t.Text, Source: t.Source, SourcePerson: t.SourcePerson, Project: t.Project, Module: t.Module, Owner: t.Owner, Plan: planner.Date(t.Plan), Finished: !t.Done.IsZero()}
		if t.Days != 0 {
			d.Days = planner.Days(t.Days)
		}
		return d
	}
	return draft{ID: id}
}

func (w *Tasks) Monday(offset int) string {
	return planner.Date(planner.Monday(time.Now()).AddDate(0, 0, 7*offset))
}

type workload struct {
	Week, Balance string
	Over          bool
}

// Preview excludes the edited task from the selected owner's weekly load.
func (w *Tasks) Preview(owner, plan string, id int) workload {
	day := planner.ParseDate(plan)
	if day.IsZero() {
		return workload{}
	}
	p := planner.Period{Anchor: day}
	load := planner.WeeklyLoad(w.db.Current().Tasks, strings.TrimSpace(owner), day, id)
	free := float64(p.Weekdays()) - load
	return workload{Week: p.Label(), Balance: planner.Days(math.Abs(free)), Over: free < 0}
}

func (w *Tasks) Save(_ context.Context, d draft, tab int) result {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	data := w.db.Current()
	all := data.Tasks
	if w.db.Failed() {
		return result{Error: "storage.error"}
	}
	t := planner.Task{ID: d.ID, Headline: strings.TrimSpace(d.Headline), Design: d.Design, Text: d.Text, Source: d.Source, SourcePerson: d.SourcePerson, Project: d.Project, Module: d.Module, Owner: d.Owner, Plan: planner.ParseDate(d.Plan), Created: time.Now()}
	for _, prev := range all {
		if prev.ID == d.ID {
			t.Container, t.ParentID, t.Origin, t.Depends = prev.Container, prev.ParentID, prev.Origin, prev.Depends
			t.Acceptance, t.Reference = prev.Acceptance, prev.Reference
			t.Created = prev.Created
			t.Done = prev.Done
			break
		}
	}
	if d.Plan != "" && t.Plan.IsZero() {
		return result{Error: "editor.invalidDate"}
	}
	if strings.TrimSpace(d.Days) != "" {
		n, err := strconv.ParseFloat(strings.TrimSpace(d.Days), 64)
		if err != nil {
			return result{Error: "editor.invalidDays"}
		}
		t.Days = n
	}
	if !d.Finished {
		t.Done = time.Time{}
	} else if t.Done.IsZero() {
		t.Done = planner.Day(time.Now())
	}
	if len(d.Children) > 0 && (t.ParentID != 0 || !t.Done.IsZero()) {
		return result{Error: "split.unavailable"}
	}
	if t.Container && !t.Done.IsZero() {
		return result{Error: "split.container"}
	}
	if errKey := planner.CompletionError(all, t); errKey != "" {
		return result{Error: errKey}
	}
	updated, err := planner.SaveTask(all, t)
	if err != nil {
		messages := map[error]string{planner.ErrEmpty: "editor.emptyText", planner.ErrOwner: "editor.needOwner", planner.ErrMissing: "editor.missing", planner.ErrDays: "editor.invalidDays"}
		return result{Error: messages[err]}
	}
	data.Tasks = updated
	if len(d.Children) > 0 {
		parentID := d.ID
		if parentID == 0 {
			parentID = updated[0].ID
		}
		next, problem := createChildren(data, parentID, d.Children)
		if problem != "" {
			return result{Error: problem}
		}
		data = next
		tab = 0
		t.Container = true
	}
	data.Remember(t)
	if w.db.SaveRecords(data) != nil {
		return result{Error: "storage.writeError"}
	}
	t.Owner = strings.TrimSpace(t.Owner)
	if t.Status() == planner.Pending {
		tab = 0
	} else if t.ID == 0 || tab == 0 || tab == 3 && !d.Finished {
		tab = 1
	}
	anchor := t.BoardDate()
	if tab == 3 {
		anchor = t.Done
	}
	id := d.ID
	if id == 0 {
		id = updated[0].ID
	}
	return result{ID: id, Tab: tab, Lane: int(t.Status()), Anchor: planner.Date(anchor)}
}

// Suggestions keeps module names scoped to the chosen project.
func (w *Tasks) Suggestions(project string) []string {
	data := w.db.Current()
	project = strings.TrimSpace(project)
	if project == "" {
		return data.Projects
	}
	return data.Modules[project]
}

// UpdateOriginal applies only a text change. Preserve scheduling and completion
// data as well as the design's original basis for a subsequent review.
func (w *Tasks) UpdateOriginal(_ context.Context, id int, previous, text string) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return "storage.error"
	}
	records := w.db.Current()
	for _, task := range records.Tasks {
		if task.ID != id {
			continue
		}
		if task.Text != previous {
			return "finder.conflict"
		}
		task.Text = strings.TrimSpace(text)
		if task.Text == "" {
			return "editor.emptyText"
		}
		tasks, err := planner.SaveTask(records.Tasks, task)
		if err != nil {
			return "finder.conflict"
		}
		records.Tasks = tasks
		if w.db.SaveRecords(records) != nil {
			return "storage.writeError"
		}
		return ""
	}
	return "editor.missing"
}
