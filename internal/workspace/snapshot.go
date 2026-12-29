package workspace

import (
	"encoding/json"
	"math"
	"strconv"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

type card struct {
	ParentID                                             int
	Container                                            bool
	DesignProgress                                       string
	ID                                                   int
	Title, Category, Owner, Schedule, Days, Done, Source string
}

// Summarize approvals for the pool without passing the documents to every card.
func designProgress(raw string) string {
	if raw == "" {
		return ""
	}
	type part struct{ Approved string }
	var book struct{ Requirements, Technical, UX, UI part }
	if json.Unmarshal([]byte(raw), &book) != nil {
		return ""
	}
	total := 0
	for _, section := range []part{book.Requirements, book.Technical, book.UX, book.UI} {
		if section.Approved != "" {
			total++
		}
	}
	return strconv.Itoa(total) + "/4"
}

func taskCard(t planner.Task) card {
	return card{ParentID: t.ParentID, Container: t.Container, DesignProgress: designProgress(t.Design), ID: t.ID, Title: t.Title(), Source: t.Source, Category: t.Category(), Owner: t.Owner, Schedule: t.Schedule(), Days: planner.Days(t.Days), Done: date(t.Done)}
}

func cards(tasks []planner.Task) []card {
	out := make([]card, 0, len(tasks))
	for _, t := range tasks {
		out = append(out, taskCard(t))
	}
	return out
}

type cell struct {
	Index, Count             int
	Start, First, Last, Days string
}

// Aggregate within the visible period, including partial weeks at month boundaries.
func overview(p planner.Period, list []planner.Task, report bool) []cell {
	cells := []cell{}
	if p.Unit == planner.Week {
		return cells
	}
	for start, end := p.Start(), p.Step(1); start.Before(end); {
		target := planner.Period{Anchor: start, Unit: p.Unit - 1}
		next := target.Step(1)
		if next.After(end) {
			next = end
		}
		c := cell{Index: start.YearDay(), Start: date(start), First: start.Format("02"), Last: next.AddDate(0, 0, -1).Format("02")}
		if p.Unit == planner.Year {
			c.First = start.Format("01")
		}
		var days float64
		for _, t := range list {
			day := t.BoardDate()
			if report {
				day = t.Done
			}
			if !day.Before(start) && day.Before(next) {
				c.Count++
				days += t.Days
			}
		}
		c.Days = planner.Days(days)
		cells = append(cells, c)
		start = next
	}
	return cells
}

type group struct {
	Name, Used, Balance string
	Over                bool
	Ratio               float64
	Items               []card
}

type snapshot struct {
	Failed, PreferenceError             bool
	Label, Previous, Next, Days, Report string
	Capacity, Count, Unplanned          int
	People                              []string
	Pool, Waiting, Unowned              []card
	Lanes                               [][]card
	Cells                               []cell
	Groups                              []group
}

func (w *Workspace) View(tab, span int, anchor string) snapshot {
	data := w.current()
	all := data.Tasks
	p := planner.Period{Anchor: parseDate(anchor), Unit: planner.Span(span)}
	if p.Anchor.IsZero() {
		p.Anchor = planner.Day(time.Now())
	}
	s := snapshot{Failed: w.failed(), PreferenceError: w.failed(), Label: p.Label(), Previous: date(p.Step(-1)), Next: date(p.Step(1)), Capacity: p.Weekdays(), Pool: []card{}, Waiting: []card{}, Unowned: []card{}, People: data.People, Groups: []group{}}
	var lanes [3][]planner.Task
	list := planner.BoardTasks(all, p)
	if tab >= 2 {
		list = planner.InPeriod(all, p, tab == 3)
	}
	for _, t := range list {
		lanes[t.Status()] = append(lanes[t.Status()], t)
	}
	for _, t := range all {
		if t.Status() == planner.Pending {
			s.Pool = append(s.Pool, taskCard(t))
		}
		if !t.Container && t.Plan.IsZero() && t.Status() != planner.Finished {
			s.Unplanned++
			lanes[t.Status()] = append(lanes[t.Status()], t)
			if t.Status() == planner.Active {
				s.Waiting = append(s.Waiting, taskCard(t))
			}
		}
	}
	for _, lane := range lanes {
		s.Lanes = append(s.Lanes, cards(lane))
	}
	s.Count = len(list)
	s.Days = planner.Days(planner.Effort(list))
	if tab == 0 {
		return s
	}
	s.Cells = overview(p, list, tab == 3)
	if tab == 1 {
		return s
	}
	if tab == 3 {
		s.Report = planner.ReportText(list)
	}
	byName := planner.ByPerson(list)
	s.Unowned = cards(byName[""])
	for _, name := range s.People {
		tasks := byName[name]
		if tab == 3 && len(tasks) == 0 {
			continue
		}
		used := planner.Effort(tasks)
		free := float64(s.Capacity) - used
		s.Groups = append(s.Groups, group{Name: name, Items: cards(tasks), Used: planner.Days(used), Balance: planner.Days(math.Abs(free)), Over: free < 0, Ratio: math.Min(1, used/float64(s.Capacity))})
	}
	return s
}
