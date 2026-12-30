package dispatch

import (
	"cmp"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

// Input excludes editor state and design documents that do not affect scheduling.
type Input struct {
	ID                                                          int
	Container, Finished                                         bool
	Depends, Headline, Text, Project, Module, Owner, Days, Plan string
}

// Recommendation values use the same decimal and ISO date strings as the editor.
// Error: container, finished, invalidDays, invalidDate, blocked, tooLarge, noPeople, unavailable.
// Basis: manual, history, default. Reason: preferred, familiar, available.
type Recommendation struct {
	Days, Basis, Error, Earliest string
	Blocked                      int
	History                      []precedent
	Options                      []scheduleOption
}

type precedent struct {
	effort                   float64
	ID, Score                int
	Title, Owner, Days, Done string
}

type scheduleOption struct {
	load                                       float64
	Owner, Plan, Finish, Used, Balance, Reason string
	Capacity, Matches                          int
	Over                                       bool
}

func Recommend(data store.Records, d Input, now time.Time) Recommendation {
	if d.Container {
		return Recommendation{Error: "container"}
	}
	if d.Finished {
		return Recommendation{Error: "finished"}
	}
	today := planner.Day(now)
	start := today
	if raw := strings.TrimSpace(d.Plan); raw != "" {
		entered := planner.ParseDate(raw)
		if entered.IsZero() {
			return Recommendation{Error: "invalidDate"}
		}
		if entered.After(start) {
			start = entered
		}
	}
	var entered float64
	if raw := strings.TrimSpace(d.Days); raw != "" {
		value, err := strconv.ParseFloat(raw, 64)
		if err != nil || math.IsNaN(value) || value < 0 || value > 365 {
			return Recommendation{Error: "invalidDays"}
		}
		entered = value
	}
	r := Recommendation{History: precedents(data.Tasks, d, today)}
	estimate, basis := estimateDays(entered, r.History)
	r.Days, r.Basis = planner.Days(estimate), basis
	anchor, blocked := constraint(data.Tasks, d, today, start)
	if blocked != 0 {
		r.Error = "blocked"
		r.Blocked = blocked
		return r
	}
	anchor = planner.Workday(anchor)
	if anchor.Year() > 9999 {
		r.Error = "invalidDate"
		return r
	}
	r.Earliest = planner.Date(anchor)
	if estimate > float64((planner.Period{Anchor: anchor}).Weekdays()) {
		r.Error = "tooLarge"
		return r
	}
	preferred := strings.TrimSpace(d.Owner)
	owners := store.IncludeName(data.People, preferred)
	if len(owners) == 0 {
		r.Error = "noPeople"
		return r
	}
	r.Options = candidates(data.Tasks, d.ID, owners, preferred, r.History, anchor, estimate)
	if len(r.Options) == 0 {
		r.Error = "unavailable"
	}
	return r
}

// Recorded person-days are estimates, not elapsed calendar time. Median is
// robust to a single unusually large or small item in this short sample.
func estimateDays(entered float64, history []precedent) (float64, string) {
	if entered > 0 {
		return entered, "manual"
	}
	if len(history) == 0 {
		return 1, "default"
	}
	values := make([]float64, len(history))
	for i, item := range history {
		values[i] = item.effort
	}
	slices.Sort(values)
	n := len(values)
	return (values[(n-1)/2] + values[n/2]) / 2, "history"
}

func candidates(tasks []planner.Task, id int, owners []string, preferred string, history []precedent, start time.Time, days float64) []scheduleOption {
	matches := map[string]int{}
	for _, h := range history {
		matches[h.Owner]++
	}
	load := planner.NewWorkload(tasks, id)
	var options []scheduleOption
	for _, owner := range owners {
		slot := load.Slot(owner, start, days)
		if slot.Start.IsZero() || slot.Finish.Year() > 9999 {
			continue
		}
		reason := "available"
		if preferred == owner {
			reason = "preferred"
		} else if matches[owner] > 0 {
			reason = "familiar"
		}
		options = append(options, scheduleOption{
			Owner: owner, Plan: planner.Date(slot.Start), Finish: planner.Date(slot.Finish),
			Used: planner.Days(slot.Used), Balance: planner.Days(slot.Balance), Capacity: slot.Capacity,
			Matches: matches[owner], Reason: reason, load: slot.Used,
		})
	}
	// Keep an explicit owner first for comparison. Otherwise rank by earliest
	// finish, then relevant experience, lighter booked workload and name.
	slices.SortFunc(options, func(a, b scheduleOption) int {
		if a.Owner == preferred && b.Owner != preferred {
			return -1
		}
		if b.Owner == preferred && a.Owner != preferred {
			return 1
		}
		return cmp.Or(
			cmp.Compare(a.Finish, b.Finish), cmp.Compare(b.Matches, a.Matches),
			cmp.Compare(a.load, b.load), cmp.Compare(a.Owner, b.Owner),
		)
	})
	return options[:min(3, len(options))]
}

// Compare only completed executable tasks with a usable recorded estimate.
// Strong title matches transfer across projects. In the same project, a
// matching module can also provide useful local evidence for sparse drafts.
func precedents(all []planner.Task, d Input, today time.Time) []precedent {
	var hits []precedent
	query := planner.NormalizeText(d.Text)
	title := planner.NormalizeText(planner.Task{Headline: d.Headline, Text: d.Text}.Title())
	project, module := strings.TrimSpace(d.Project), strings.TrimSpace(d.Module)
	for _, t := range all {
		if (d.ID != 0 && t.ID == d.ID) || t.Container || t.Done.IsZero() || t.Done.After(today) || !(t.Days > 0 && t.Days <= 365) {
			continue
		}
		score := max(
			planner.Similarity(title, planner.NormalizeText(t.Title())),
			planner.Similarity(query, planner.NormalizeText(t.Text)),
		)
		if project != "" && project == t.Project {
			score += 10
			if module != "" && module == t.Module {
				score += 25
			}
		}
		if score < 35 {
			continue
		}
		hits = append(hits, precedent{
			ID: t.ID, Score: min(100, score), Title: t.Title(), Owner: t.Owner,
			Done: planner.Date(t.Done), Days: planner.Days(t.Days), effort: t.Days,
		})
	}
	slices.SortFunc(hits, func(a, b precedent) int {
		if a.Score != b.Score {
			return b.Score - a.Score
		}
		if a.Done != b.Done {
			return cmp.Compare(b.Done, a.Done)
		}
		return cmp.Compare(b.ID, a.ID)
	})
	return hits[:min(5, len(hits))]
}

// A saved task's links are authoritative. Walk through unfinished dependencies
// to account for chains with stale start dates. Unknown, overdue, unassigned or
// cyclic work needs manual review before a date can be suggested.
func constraint(all []planner.Task, d Input, today, start time.Time) (time.Time, int) {
	if d.ID == 0 && d.Depends == "" {
		return start, 0
	}
	byID := make(map[int]*planner.Task, len(all))
	for i := range all {
		byID[all[i].ID] = &all[i]
	}
	needs := d.Depends
	if existing, ok := byID[d.ID]; d.ID != 0 && ok {
		needs = existing.Depends
	}
	if needs == "" {
		return start, 0
	}
	visiting := map[int]bool{d.ID: true}
	resolved := map[int]time.Time{}
	var release func(int) (time.Time, int)
	release = func(id int) (time.Time, int) {
		if ready, ok := resolved[id]; ok {
			return ready, 0
		}
		task, ok := byID[id]
		if !ok || visiting[id] || task.Container {
			return time.Time{}, id
		}
		if !task.Done.IsZero() {
			return time.Time{}, 0
		}
		plan := task.Plan
		if plan.IsZero() || task.Owner == "" {
			return time.Time{}, id
		}
		visiting[id] = true
		for _, dep := range planner.Prerequisites(task.Depends) {
			ready, blocked := release(dep)
			if blocked != 0 {
				return time.Time{}, blocked
			}
			if ready.After(plan) {
				plan = ready
			}
		}
		delete(visiting, id)
		finish := planner.Finish(plan, task.Days)
		if finish.Before(today) {
			return time.Time{}, id
		}
		ready := planner.Workday(finish.AddDate(0, 0, 1))
		resolved[id] = ready
		return ready, 0
	}
	for _, id := range planner.Prerequisites(needs) {
		ready, blocked := release(id)
		if blocked != 0 {
			return time.Time{}, blocked
		}
		if ready.After(start) {
			start = ready
		}
	}
	return start, 0
}
