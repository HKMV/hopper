package planner

import "time"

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
