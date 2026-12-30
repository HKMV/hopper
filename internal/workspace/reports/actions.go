package reports

import (
	"context"

	"github.com/HKMV/hopper/internal/planner"
)

type reportGrouping Grouping
type exportRequest Request
type exportResult Result

func (w *Reports) reportTasks(span int, start string) []planner.Task {
	p := planner.Period{Anchor: planner.ParseDate(start), Unit: planner.Span(span)}
	if span < 0 || span > int(planner.Year) || p.Anchor.IsZero() || planner.Date(p.Start()) != start {
		return nil
	}
	return planner.InPeriod(w.db.Current().Tasks, p, true)
}

func (w *Reports) GroupReport(span int, start, by, missing string) reportGrouping {
	return reportGrouping(Group(w.reportTasks(span, start), by, missing))
}

func (w *Reports) ExportReport(_ context.Context, r exportRequest) exportResult {
	return exportResult(Export(Request(r)))
}
