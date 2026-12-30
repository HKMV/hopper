package planner

import (
	"math"
	"time"
)

// Workday returns the next weekday, including the supplied day if applicable.
func Workday(day time.Time) time.Time {
	d := Day(day)
	for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
		d = d.AddDate(0, 0, 1)
	}
	return d
}

// Finish is inclusive. Fractions consume part of a working day. Guard the
// same effort range as SaveTask before converting to a calendar offset.
func Finish(start time.Time, effort float64) time.Time {
	if start.IsZero() || !(effort > 0 && effort <= 365) {
		return time.Time{}
	}
	first := Workday(start)
	n := int(math.Ceil(effort)) - 1
	weekends := (int(first.Weekday()) - 1 + n) / 5
	return first.AddDate(0, 0, n+2*weekends)
}

// WeekPlan describes a hypothetical assignment. The application groups the
// entire estimate in its start week, even if the projected finish is later.
type WeekPlan struct {
	Start, Finish time.Time
	Used, Balance float64
	Capacity      int
}

// Workload indexes the immutable task snapshot by owner and planning week.
type Workload map[string]map[time.Time][]Task

// NewWorkload follows WeeklyLoad and omits the task under review.
func NewWorkload(all []Task, exclude int) Workload {
	load := Workload{}
	for _, t := range all {
		if t.Container || (exclude != 0 && t.ID == exclude) || t.Owner == "" || t.Plan.IsZero() || t.Days <= 0 {
			continue
		}
		if load[t.Owner] == nil {
			load[t.Owner] = map[time.Time][]Task{}
		}
		week := Monday(t.Plan)
		load[t.Owner][week] = append(load[t.Owner][week], t)
	}
	return load
}

// Slot searches a year from the requested date. Each task is charged to
// exactly one week by the board and reports, so never silently split an
// estimate across weeks or return a slot that exceeds the reported capacity.
func (load Workload) Slot(owner string, earliest time.Time, effort float64) WeekPlan {
	if owner == "" || earliest.IsZero() || !(effort > 0) {
		return WeekPlan{}
	}
	first := Workday(earliest)
	week := Monday(first)
	capacity := (Period{Anchor: week, Unit: Week}).Weekdays()
	if effort > float64(capacity) {
		return WeekPlan{}
	}
	const epsilon = 1e-9
	for n := 0; n < 52; n++ {
		start := week.AddDate(0, 0, 7*n)
		tasks := load[owner][start]
		used := Effort(tasks)
		balance := float64(capacity) - used - effort
		if balance < -epsilon {
			continue
		}
		if math.Abs(balance) < epsilon {
			balance = 0
		}
		slot := WeekPlan{Used: used, Balance: balance, Capacity: capacity}
		// Reserve existing work first at its planned weekday. The estimate
		// can use fractional free days, but not days before the user's date.
		var demand [7]float64
		for _, t := range tasks {
			demand[(int(t.Plan.Weekday())+6)%7] += t.Days
		}
		left, queued := effort, 0.0
		for i := 0; i < capacity; i++ {
			day := start.AddDate(0, 0, i)
			queued += demand[i]
			room := math.Max(0, 1-queued)
			queued = math.Max(0, queued-1)
			if day.Before(first) || room <= epsilon {
				continue
			}
			if slot.Start.IsZero() {
				slot.Start = day
			}
			left -= room
			if left <= epsilon {
				slot.Finish = day
				return slot
			}
		}
	}
	return WeekPlan{}
}
