package workspace

import (
	"cmp"
	"math"
	"slices"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

type assignmentReview struct {
	Error, Total                         string
	Reassigned, Unestimated, Unscheduled int
	Weeks                                []assignmentWeek
	Options                              []scheduleOption
}

type assignmentWeek struct {
	Owner, Week, Booked, Added, Balance string
	Projected, ProjectedBalance         string
	Ratio                               float64
	Over, Carry, ProjectedOver          bool
}

type assignmentKey struct {
	owner  string
	monday time.Time
}

type assignmentLoad struct {
	booked, added, projected float64
	affected                 bool
}

// AssignmentPreview uses the same patch and validation as Assign. All totals
// are rebuilt from the proposed snapshot, so moving a task cannot count it twice.
func (w *Workspace) AssignmentPreview(change assignment) assignmentReview {
	if w.database == nil || w.failed() {
		return assignmentReview{Error: "storage.error"}
	}
	return previewAssignment(w.current(), change, planner.Day(time.Now()))
}

func previewAssignment(data records, change assignment, today time.Time) assignmentReview {
	next, key := applyAssignment(data, change)
	if key != "" && key != "inbox.choose" {
		return assignmentReview{Error: key}
	}
	ids := make(map[int]bool, len(change.TaskIDs))
	for _, id := range change.TaskIDs {
		ids[id] = true
	}
	var result assignmentReview
	var selected []planner.Task
	owners := map[string]bool{}
	for i, task := range next.Tasks {
		if !ids[task.ID] {
			continue
		}
		selected = append(selected, task)
		if old := data.Tasks[i].Owner; old != "" && old != task.Owner {
			result.Reassigned++
		}
		if task.Days == 0 {
			result.Unestimated++
		}
		if task.Plan.IsZero() || task.Owner == "" {
			result.Unscheduled++
		} else {
			owners[task.Owner] = true
		}
	}
	if len(selected) != len(change.TaskIDs) || len(selected) == 0 {
		return assignmentReview{Error: "editor.missing"}
	}
	effort := planner.Effort(selected)
	result.Total = displayLoad(effort)
	loads := assignmentLoads(next.Tasks, owners, ids)
	needsSlot := result.Unscheduled > 0
	for k, load := range loads {
		if !load.affected {
			continue
		}
		period := planner.Period{Anchor: k.monday}
		capacity := period.Weekdays()
		booked := load.booked + load.added
		free, projectedFree := float64(capacity)-booked, float64(capacity)-load.projected
		row := assignmentWeek{
			Owner: k.owner, Week: period.Label(),
			Booked: displayLoad(load.booked), Added: displayLoad(load.added),
			Balance: displayLoad(math.Abs(free)), Over: free < -1e-9,
			Ratio: booked / float64(capacity), Carry: math.Abs(booked-load.projected) > 1e-9,
			Projected: displayLoad(load.projected), ProjectedBalance: displayLoad(math.Abs(projectedFree)), ProjectedOver: projectedFree < -1e-9,
		}
		needsSlot = needsSlot || row.Over || row.ProjectedOver
		result.Weeks = append(result.Weeks, row)
	}
	slices.SortFunc(result.Weeks, func(a, b assignmentWeek) int {
		return cmp.Or(cmp.Compare(a.Week, b.Week), cmp.Compare(a.Owner, b.Owner))
	})
	if needsSlot && result.Unestimated == 0 && effort <= float64((planner.Period{Anchor: today}).Weekdays()) {
		result.Options = assignmentSlots(next, selected, ids, effort, today)
	}
	return result
}

// The people summary charges effort to the plan's start week. The matrix
// spreads it over workdays. Keep both numbers visible when they differ,
// including weekend starts and work carried in from unselected tasks.
func assignmentLoads(tasks []planner.Task, owners map[string]bool, ids map[int]bool) map[assignmentKey]*assignmentLoad {
	loads := map[assignmentKey]*assignmentLoad{}
	for _, task := range tasks {
		if task.Container || !owners[task.Owner] || task.Plan.IsZero() || !(task.Days > 0 && task.Days <= 365) {
			continue
		}
		selected := ids[task.ID]
		week := func(day time.Time) *assignmentLoad {
			key := assignmentKey{task.Owner, planner.Monday(day)}
			if loads[key] == nil {
				loads[key] = &assignmentLoad{}
			}
			row := loads[key]
			row.affected = row.affected || selected
			return row
		}
		if selected {
			week(task.Plan).added += task.Days
		} else {
			week(task.Plan).booked += task.Days
		}
		start := planner.Workday(task.Plan)
		for remaining := task.Days; remaining > 0; {
			part := min(remaining, float64(time.Friday-start.Weekday()+1))
			week(start).projected += part
			remaining -= part
			start = planner.Monday(start).AddDate(0, 0, 7)
		}
	}
	return loads
}

// Offer a single common slot only when the selection has one target. A
// suggestion must never flatten an intentionally mixed set of people/dates.
func assignmentSlots(data records, selected []planner.Task, ids map[int]bool, effort float64, today time.Time) []scheduleOption {
	first := selected[0]
	start := today
	if first.Plan.After(start) {
		start = first.Plan
	}
	var other []planner.Task
	for _, task := range data.Tasks {
		if !ids[task.ID] {
			other = append(other, task)
		}
	}
	for _, task := range selected {
		if first.Owner != task.Owner || !first.Plan.Equal(task.Plan) {
			return nil
		}
		if task.Depends != "" {
			// Dependencies inside the batch cannot share a start date. An
			// absent dependency in the remaining snapshot is also blocked.
			ready, blocked := constraint(other, draft{ID: task.ID, Depends: task.Depends}, today, start)
			if blocked != 0 {
				return nil
			}
			start = ready
		}
	}
	options := candidates(other, 0, data.People, first.Owner, nil, start, effort)
	return slices.DeleteFunc(options, func(slot scheduleOption) bool {
		if slot.Owner == first.Owner && slot.Plan == date(first.Plan) {
			return true
		}
		// Slot already checked start-week effort. Also reject carry-in
		// that would exceed the projected workweek of the proposed date.
		period := planner.Period{Anchor: parseDate(slot.Plan)}
		used := 0.0
		for _, day := range planner.ScheduleDays(other, period, planner.Planned) {
			for _, entry := range day.Entries {
				if entry.Task.Owner == slot.Owner {
					used += entry.Effort
				}
			}
		}
		return used+effort > float64(period.Weekdays())+1e-9
	})
}
