package reports

import (
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

type Request struct {
	Span                                                int
	Start, By, Text, Extension, Path, Missing, Snapshot string
	Summary, Details, Overview, Final, TaskList, Week   string
	SummaryLabels, DetailLabels                         []string
}

type Result struct{ Error, URL string }

// Export renders the same task snapshot the user reviewed, including
// when they explicitly choose to export an older local draft.
func Export(r Request) Result {
	if strings.TrimSpace(r.Text) == "" || (r.By != "owner" && r.By != "project" && r.By != "module") || r.Span < 0 || r.Span > 2 || planner.ParseDate(r.Start).IsZero() {
		return Result{Error: "reportNext.failed"}
	}
	var data []byte
	var err error
	mime := "text/markdown;charset=utf-8"
	switch r.Extension {
	case "md":
		data = []byte(r.Text)
	case "xlsx":
		mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		if len(r.SummaryLabels) != 4 || len(r.DetailLabels) != 7 {
			return Result{Error: "reportNext.failed"}
		}
		period := planner.Period{Anchor: planner.ParseDate(r.Start), Unit: planner.Span(r.Span)}
		tasks, ok := readRows(r.Snapshot, period)
		if !ok || planner.Date(period.Start()) != r.Start {
			return Result{Error: "reportNext.failed"}
		}
		data, err = workbook(r, tasks)
	default:
		return Result{Error: "reportNext.failed"}
	}
	if err != nil {
		return Result{Error: "reportNext.failed"}
	}
	name := "Hopper-" + []string{"week", "month", "year"}[r.Span] + "-" + r.Start + "." + r.Extension
	link, err := saveReportFile(r.Path, name, mime, data)
	if err != nil {
		return Result{Error: "reportNext.failed"}
	}
	return Result{URL: link}
}
