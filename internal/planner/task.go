// Package planner handles task validation, scheduling, workload and report grouping.
package planner

import (
	"errors"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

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
	Container                              bool
	ParentID                               int
	Origin, Depends, Acceptance, Reference string
	Headline, Design                       string
	ID                                     int
	Text, Project, Module, Owner, Source   string
	// SourcePerson is an optional free-text name that is independent of the
	// captured Source app and the assigned Owner. Older backup archives never
	// contain the field, so an empty value stays out of the JSON and their
	// canonical form remains unchanged.
	SourcePerson        string `json:"SourcePerson,omitempty"`
	Days                float64
	Created, Plan, Done time.Time
}

func (t Task) Status() Stage {
	if t.Container {
		return Pending
	}
	if !t.Done.IsZero() {
		return Finished
	}
	if t.Owner != "" {
		return Active
	}
	return Pending
}
func (t Task) Title() string {
	if t.Headline != "" {
		return t.Headline
	}
	return strings.SplitN(t.Text, "\n", 2)[0]
}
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
		if !t.Container {
			total += t.Days
		}
	}
	return total
}

// Keep the previous snapshot intact until storage accepts the entire update.
func SaveTask(all []Task, t Task) ([]Task, error) {
	t.Text = strings.TrimSpace(t.Text)
	t.Source = strings.TrimSpace(t.Source)
	t.SourcePerson = strings.TrimSpace(t.SourcePerson)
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
