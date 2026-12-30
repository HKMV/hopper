package planner

import (
	"math"
	"time"
)

// A scheduled item belongs to one planning period. Reports use the actual completion day.
func InPeriod(all []Task, p Period, report bool) []Task {
	var list []Task
	for _, t := range all {
		if t.Container {
			continue
		}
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
		if t.Container {
			continue
		}
		if p.Contains(t.BoardDate()) {
			list = append(list, t)
		}
	}
	return list
}

// DisplayLoad rounds fractional workdays for the matrix and assignment review.
func DisplayLoad(days float64) string { return Days(math.Round(days*100) / 100) }
