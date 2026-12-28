// Package planner handles task validation, scheduling, workload and report grouping.
package planner

import (
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Dates are local calendar labels stored at UTC midnight, like nsgo's DatePicker.
func Day(t time.Time) time.Time    { return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC) }
func Monday(t time.Time) time.Time { return Day(t).AddDate(0, 0, -(int(t.Weekday())+6)%7) }

type Span int

const (
	Week Span = iota
	Month
	Year
)

type Period struct {
	Anchor time.Time
	Unit   Span
}

func (p Period) Start() time.Time {
	switch p.Unit {
	case Month:
		return Day(p.Anchor).AddDate(0, 0, 1-p.Anchor.Day())
	case Year:
		return time.Date(p.Anchor.Year(), 1, 1, 0, 0, 0, 0, time.UTC)
	}
	return Monday(p.Anchor)
}
func (p Period) Step(n int) time.Time {
	t := p.Start()
	switch p.Unit {
	case Month:
		return t.AddDate(0, n, 0)
	case Year:
		return t.AddDate(n, 0, 0)
	}
	return t.AddDate(0, 0, n*7)
}
func (p Period) Contains(t time.Time) bool {
	return !t.IsZero() && !t.Before(p.Start()) && t.Before(p.Step(1))
}
func (p Period) Label() string {
	t := p.Start()
	switch p.Unit {
	case Month:
		return t.Format("2006.01")
	case Year:
		return t.Format("2006")
	}
	return t.Format("2006.01.02") + " – " + p.Step(1).AddDate(0, 0, -1).Format("01.02")
}
func (p Period) Weekdays() int {
	count := 0
	end := p.Step(1)
	for t := p.Start(); t.Before(end); t = t.AddDate(0, 0, 1) {
		if t.Weekday() != time.Saturday && t.Weekday() != time.Sunday {
			count++
		}
	}
	return count
}

type Stage int

const (
	Pending Stage = iota
	Active
	Finished
)

var (
	ErrEmpty   = errors.New("missing text")
	ErrOwner   = errors.New("missing owner on completion")
	ErrMissing = errors.New("unknown task")
	ErrDays    = errors.New("invalid number of days")
)

type Task struct {
	ID                           int
	Text, Project, Module, Owner string
	Days                         float64
	Created, Plan, Done          time.Time
}

func (t Task) Status() Stage {
	if !t.Done.IsZero() {
		return Finished
	}
	if t.Owner != "" {
		return Active
	}
	return Pending
}
func (t Task) Title() string { return strings.SplitN(t.Text, "\n", 2)[0] }
func (t Task) Category() string {
	name := strings.Join(slices.DeleteFunc([]string{t.Project, t.Module}, func(s string) bool { return s == "" }), " / ")
	if name == "" {
		return ""
	}
	return name
}
func (t Task) Schedule() string {
	if t.Plan.IsZero() {
		return ""
	}
	return t.Plan.Format("01/02")
}
func Days(n float64) string { return strconv.FormatFloat(n, 'f', -1, 64) }
func Effort(list []Task) float64 {
	var total float64
	for _, t := range list {
		total += t.Days
	}
	return total
}

// A scheduled item belongs to one planning period. Reports use the actual completion day.
func InPeriod(all []Task, p Period, report bool) []Task {
	var list []Task
	for _, t := range all {
		date := t.Plan
		if report {
			date = t.Done
		}
		if p.Contains(date) {
			list = append(list, t)
		}
	}
	return list
}
func ByPerson(list []Task) map[string][]Task {
	groups := map[string][]Task{}
	for _, t := range list {
		groups[t.Owner] = append(groups[t.Owner], t)
	}
	return groups
}
func ReportText(list []Task) string {
	groups := ByPerson(list)
	var b strings.Builder
	for _, name := range SortedNames(groups) {
		fmt.Fprintf(&b, "%s：\n\n", name)
		for i, t := range groups[name] {
			fmt.Fprintf(&b, "%d. %s/%s\n", i+1, t.Title(), Days(t.Days))
		}
		b.WriteString("\n")
	}
	return b.String()
}
func SortedNames(groups map[string][]Task) []string {
	var names []string
	for name := range groups {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

// Keep the previous snapshot intact until storage accepts the entire update.
func SaveTask(all []Task, t Task) ([]Task, error) {
	t.Text = strings.TrimSpace(t.Text)
	t.Project = strings.TrimSpace(t.Project)
	t.Module = strings.TrimSpace(t.Module)
	t.Owner = strings.TrimSpace(t.Owner)
	if math.IsNaN(t.Days) || math.IsInf(t.Days, 0) || t.Days < 0 || t.Days > 365 {
		return nil, ErrDays
	}
	if t.Text == "" {
		return nil, ErrEmpty
	}
	if t.Owner == "" && !t.Done.IsZero() {
		return nil, ErrOwner
	}
	if t.ID == 0 {
		for _, existing := range all {
			t.ID = max(t.ID, existing.ID)
		}
		t.ID++
		return append([]Task{t}, all...), nil
	}
	updated := slices.Clone(all)
	for i, old := range all {
		if old.ID == t.ID {
			updated[i] = t
			return updated, nil
		}
	}
	return nil, ErrMissing
}

// WeeklyLoad excludes the task being edited to prevent double counting.
func WeeklyLoad(all []Task, owner string, date time.Time, exclude int) float64 {
	var used float64
	for _, t := range InPeriod(all, Period{date, Week}, false) {
		if t.Owner == owner && t.ID != exclude {
			used += t.Days
		}
	}
	return used
}

// BoardDate keeps an unscheduled task discoverable after completion without
// fabricating a planned date or changing the team's capacity figures.
func (t Task) BoardDate() time.Time {
	if t.Plan.IsZero() {
		return t.Done
	}
	return t.Plan
}

func BoardTasks(all []Task, p Period) []Task {
	var list []Task
	for _, t := range all {
		if p.Contains(t.BoardDate()) {
			list = append(list, t)
		}
	}
	return list
}
