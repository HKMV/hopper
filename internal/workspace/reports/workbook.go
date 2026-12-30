package reports

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/xlsx"
)

// Weeks are clipped at both period boundaries, including weekend completions.
func weekNumber(p planner.Period, d time.Time) int {
	return int(planner.Monday(d).Sub(planner.Monday(p.Start())).Hours()/168) + 1
}

func workbook(r Request, tasks []planner.Task) ([]byte, error) {
	p := planner.Period{Anchor: planner.ParseDate(r.Start), Unit: planner.Span(r.Span)}
	groups := buckets(tasks, r.By, r.Missing)
	summary := xlsx.Sheet{Name: r.Summary, Widths: []int{32, 16, 23, 23}}
	detail := xlsx.Sheet{Name: r.Details, Widths: []int{10, 58, 18, 18, 15, 20, 36}}
	overview := xlsx.Sheet{Name: r.Overview, Widths: []int{10, 32, 84}}
	final := xlsx.Sheet{Name: r.Final, Widths: []int{106}}
	labels := func(a []string) []any {
		out := make([]any, len(a))
		for i, s := range a {
			out[i] = s
		}
		return out
	}
	weekLabel := func(n int) string { return strings.ReplaceAll(r.Week, "{n}", fmt.Sprint(n)) }
	weeks := weekNumber(p, p.Step(1).AddDate(0, 0, -1))
	header := labels(r.SummaryLabels)
	for i := 1; i <= weeks; i++ {
		start := planner.Monday(p.Start()).AddDate(0, 0, 7*(i-1))
		end := start.AddDate(0, 0, 6)
		if start.Before(p.Start()) {
			start = p.Start()
		}
		if !end.Before(p.Step(1)) {
			end = p.Step(1).AddDate(0, 0, -1)
		}
		header = append(header, weekLabel(i)+" ("+start.Format("1/2")+"–"+end.Format("1/2")+")")
		summary.Widths = append(summary.Widths, 23)
	}
	summary.Rows = [][]any{{p.Label() + " · " + r.Summary}, header}
	detail.Rows = [][]any{{p.Label() + " · " + r.Details}, labels(r.DetailLabels)}
	overview.Rows = [][]any{{p.Label() + " · " + r.Overview}, {r.DetailLabels[0], r.SummaryLabels[0], r.TaskList}}
	final.Rows = [][]any{{r.Final}, {p.Label()}}
	for _, line := range strings.Split(r.Text, "\n") {
		final.Rows = append(final.Rows, []any{line})
	}
	for g, name := range planner.SortedNames(groups) {
		list := groups[name]
		days := planner.Effort(list)
		totals := []any{name, len(list), days * 8, days}
		hours := make([]float64, weeks)
		detail.Rows = append(detail.Rows, []any{name})
		var lines []string
		for i, task := range list {
			week := weekNumber(p, task.Done)
			hours[week-1] += task.Days * 8
			detail.Rows = append(detail.Rows, []any{i + 1, task.Title(), task.Days * 8, task.Days, weekLabel(week), planner.Date(task.Plan), strings.Join([]string{planner.Date(task.Done), task.Owner, task.Category()}, " · ")})
			lines = append(lines, fmt.Sprintf("%d. %s/%s", i+1, task.Title(), planner.Days(task.Days)))
		}
		for _, v := range hours {
			totals = append(totals, math.Round(v*1e8)/1e8)
		}
		summary.Rows = append(summary.Rows, totals)
		for i := 0; i < len(lines); i += 15 {
			overview.Rows = append(overview.Rows, []any{g + 1, name, strings.Join(lines[i:min(i+15, len(lines))], "\n")})
		}
	}
	return xlsx.Encode([]xlsx.Sheet{summary, detail, overview, final})
}
