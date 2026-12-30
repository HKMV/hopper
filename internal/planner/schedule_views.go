package planner

import "time"

// ScheduleEntry is a projection only. Effort is the part occupying this day,
// while Task.Days remains the complete estimate charged to the plan date.
type ScheduleEntry struct {
	Task                 *Task
	Effort               float64
	Continued, Continues bool
}

type ScheduleDay struct {
	Date    time.Time
	Entries []ScheduleEntry
}

type ScheduleBasis int

const (
	Planned ScheduleBasis = iota
	BoardSchedule
	CompletedSchedule
	PlanStarts
)

// ScheduleDays expands work over weekdays, including carry-in from earlier
// periods. Undated completions on the board and report entries are events,
// never spans. Returned task pointers refer to the read-only snapshot.
func ScheduleDays(tasks []Task, p Period, basis ScheduleBasis) []ScheduleDay {
	start, end := p.Start(), p.Step(1)
	days := make([]ScheduleDay, int(end.Sub(start)/(24*time.Hour)))
	for i := range days {
		days[i].Date = start.AddDate(0, 0, i)
	}
	for i := range tasks {
		task := &tasks[i]
		if task.Container {
			continue
		}
		at := task.Plan
		event := basis == CompletedSchedule || basis == BoardSchedule && at.IsZero()
		if event {
			at = task.Done
		}
		if at.IsZero() || !at.Before(end) {
			continue
		}
		add := func(d time.Time, effort float64, more bool) {
			if d.Before(start) || !d.Before(end) {
				return
			}
			day := &days[int(d.Sub(start)/(24*time.Hour))]
			day.Entries = append(day.Entries, ScheduleEntry{task, effort, d.After(at), more})
		}
		if event || basis == PlanStarts || task.Days <= 0 {
			add(at, task.Days, false)
			continue
		}
		finish := Finish(at, task.Days)
		if finish.Before(start) {
			continue
		}
		first := Workday(at)
		// Preserve the planned weekend marker without allocating weekend capacity.
		if first.After(at) {
			add(at, 0, true)
		}
		for d, remaining := first, task.Days; d.Before(end) && !d.After(finish); d, remaining = Workday(d.AddDate(0, 0, 1)), remaining-1 {
			add(d, min(remaining, 1), d.Before(finish))
		}
	}
	return days
}
