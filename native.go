package main

import (
	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
	"math"
	"strconv"
	"strings"
	"time"
)

type preferences struct{ Theme, Language, Mode string }

type Workspace struct {
	tasks *core.Persisted[[]planner.Task]
	prefs *core.Persisted[preferences]
}

func init() {
	tsx.RegisterClass("hopper/native", "Workspace", tsx.Class[Workspace]{New: openWorkspace})
}

func openWorkspace(cx *core.Scope) *Workspace {
	opt := core.PersistOptions{Version: 1}
	return &Workspace{core.NewPersisted(cx, "hopper.tasks", []planner.Task{}, opt), core.NewPersisted(cx, "hopper.preferences", preferences{}, opt)}
}
func (w *Workspace) Preferences() preferences { return w.prefs.GetUntracked() }
func (w *Workspace) Configure(p preferences) bool {
	return w.prefs.Err() == nil && w.prefs.Set(p) == nil
}

type draft struct {
	ID                                       int
	Text, Project, Module, Owner, Days, Plan string
	Finished                                 bool
}

type result struct {
	Error     string
	Tab, Lane int
	Anchor    string
}

func date(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.DateOnly)
}

func parseDate(s string) time.Time {
	d, _ := time.Parse(time.DateOnly, s)
	return d
}

func (w *Workspace) Edit(id int) draft {
	for _, t := range w.tasks.GetUntracked() {
		if t.ID != id {
			continue
		}
		d := draft{ID: id, Text: t.Text, Project: t.Project, Module: t.Module, Owner: t.Owner, Plan: date(t.Plan), Finished: !t.Done.IsZero()}
		if t.Days != 0 {
			d.Days = planner.Days(t.Days)
		}
		return d
	}
	return draft{ID: id}
}

func (w *Workspace) Monday(offset int) string {
	return date(planner.Monday(time.Now()).AddDate(0, 0, 7*offset))
}

type workload struct {
	Week, Balance string
	Over          bool
}

// Preview excludes the edited task from the selected owner's weekly load.
func (w *Workspace) Preview(owner, plan string, id int) workload {
	day := parseDate(plan)
	if day.IsZero() {
		return workload{}
	}
	p := planner.Period{Anchor: day}
	load := planner.WeeklyLoad(w.tasks.GetUntracked(), strings.TrimSpace(owner), day, id)
	free := float64(p.Weekdays()) - load
	return workload{Week: p.Label(), Balance: planner.Days(math.Abs(free)), Over: free < 0}
}

func (w *Workspace) Save(d draft, tab int) result {
	all := w.tasks.GetUntracked()
	if w.tasks.Err() != nil {
		return result{Error: "storage.error"}
	}
	t := planner.Task{ID: d.ID, Text: d.Text, Project: d.Project, Module: d.Module, Owner: d.Owner, Plan: parseDate(d.Plan), Created: time.Now()}
	for _, prev := range all {
		if prev.ID == d.ID {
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
	updated, err := planner.SaveTask(all, t)
	if err != nil {
		messages := map[error]string{planner.ErrEmpty: "editor.emptyText", planner.ErrOwner: "editor.needOwner", planner.ErrMissing: "editor.missing", planner.ErrDays: "editor.invalidDays"}
		return result{Error: messages[err]}
	}
	if w.tasks.Set(updated) != nil {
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
	return result{Tab: tab, Lane: int(t.Status()), Anchor: date(anchor)}
}
