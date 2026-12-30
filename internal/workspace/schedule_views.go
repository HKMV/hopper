package workspace

import (
	"math"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func schedulePeriod(span int, anchor string) planner.Period {
	day := parseDate(anchor)
	if day.IsZero() {
		day = planner.Day(time.Now())
	}
	return planner.Period{Unit: planner.Span(span), Anchor: day}
}

type calendarDay struct {
	Date, Title                 string
	Number, Count               int
	Today, Continued, Continues bool
	TaskIDs                     []int
}

type calendarBlock struct {
	Index int
	Days  []calendarDay
}

// ScheduleCalendar returns one Monday-aligned row per week, or one mini
// calendar per month. Annual cells only need counts, not copies of task data.
func (w *Workspace) ScheduleCalendar(tab, span int, anchor string) []calendarBlock {
	if span != int(planner.Month) && span != int(planner.Year) {
		return nil
	}
	p := schedulePeriod(span, anchor)
	basis := planner.Planned
	if tab == 1 {
		basis = planner.BoardSchedule
	} else if tab == 3 {
		basis = planner.CompletedSchedule
	}
	var blocks []calendarBlock
	today := planner.Day(time.Now())
	for _, day := range planner.ScheduleDays(w.current().Tasks, p, basis) {
		d := day.Date
		if len(blocks) == 0 || p.Unit == planner.Year && d.Day() == 1 || p.Unit == planner.Month && d.Weekday() == time.Monday {
			blocks = append(blocks, calendarBlock{Index: d.YearDay(), Days: make([]calendarDay, (int(d.Weekday())+6)%7)})
		}
		cell := calendarDay{Number: d.Day(), Count: len(day.Entries), Today: d.Equal(today)}
		if p.Unit == planner.Month {
			cell.Date = date(d)
			for i, item := range day.Entries {
				cell.TaskIDs = append(cell.TaskIDs, item.Task.ID)
				if i == 0 || item.Continued && !cell.Continued {
					cell.Title = item.Task.Title()
				}
				cell.Continued = cell.Continued || item.Continued
				cell.Continues = cell.Continues || item.Continues
			}
		}
		block := &blocks[len(blocks)-1]
		block.Days = append(block.Days, cell)
	}
	for i, b := range blocks {
		if n := len(b.Days) % 7; n != 0 {
			blocks[i].Days = append(b.Days, make([]calendarDay, 7-n)...)
		}
	}
	return blocks
}

type scheduleColumn struct {
	Start, End, Label string
	Capacity          int
}
type scheduleLoad struct {
	Used, Balance string
	Over, Full    bool
	TaskIDs       []int
}
type scheduleRow struct {
	Name  string
	Loads []scheduleLoad
}
type scheduleMatrix struct {
	Columns []scheduleColumn
	Rows    []scheduleRow
}

// ScheduleMatrix shows daily occupancy in week mode. Longer spans use
// estimates grouped by start date, matching the existing period summaries.
func (w *Workspace) ScheduleMatrix(span int, anchor string) scheduleMatrix {
	data := w.current()
	p := schedulePeriod(span, anchor)
	var result scheduleMatrix
	people := map[string]int{}
	for i, name := range data.People {
		people[name] = i
		result.Rows = append(result.Rows, scheduleRow{Name: name})
	}
	if len(people) == 0 {
		return result
	}
	basis := planner.PlanStarts
	if p.Unit == planner.Week {
		basis = planner.Planned
	}
	days := planner.ScheduleDays(data.Tasks, p, basis)
	for len(days) > 0 {
		first := days[0].Date
		n := 1
		if p.Unit != planner.Week {
			boundary := (planner.Period{Unit: p.Unit - 1, Anchor: first}).Step(1)
			n = min(len(days), int(boundary.Sub(first)/(24*time.Hour)))
		}
		last := days[n-1].Date
		col := scheduleColumn{Start: date(first), End: date(last), Label: first.Format("02")}
		if p.Unit == planner.Month && n > 1 {
			col.Label += "–" + last.Format("02")
		}
		if p.Unit == planner.Year {
			col.Label = first.Format("01")
		}
		used := make([]float64, len(result.Rows))
		loads := make([]scheduleLoad, len(result.Rows))
		for _, day := range days[:n] {
			if day.Date.Weekday() != time.Saturday && day.Date.Weekday() != time.Sunday {
				col.Capacity++
			}
			for _, entry := range day.Entries {
				i, ok := people[entry.Task.Owner]
				if !ok {
					continue
				}
				used[i] += entry.Effort
				loads[i].TaskIDs = append(loads[i].TaskIDs, entry.Task.ID)
			}
		}
		for i, load := range loads {
			free := float64(col.Capacity) - used[i]
			load.Used = displayLoad(used[i])
			load.Balance = displayLoad(math.Abs(free))
			load.Over = free < -1e-9
			load.Full = math.Abs(free) < 1e-9
			result.Rows[i].Loads = append(result.Rows[i].Loads, load)
		}
		result.Columns = append(result.Columns, col)
		days = days[n:]
	}
	return result
}

func displayLoad(days float64) string { return planner.Days(math.Round(days*100) / 100) }

// Resolve the selected cell lazily, keeping repeated multi-day cards off the bridge.
func (w *Workspace) ScheduleCards(ids []int) []card {
	chosen := make(map[int]bool, len(ids))
	for _, id := range ids {
		chosen[id] = true
	}
	var items []card
	for _, task := range w.current().Tasks {
		if chosen[task.ID] && !task.Container {
			items = append(items, taskCard(task))
		}
	}
	return items
}
