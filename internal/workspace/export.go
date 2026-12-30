package workspace

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

type reportGrouping struct{ Text, Fingerprint, Snapshot string }

// Group by the project and module together: module names are only unique inside a project.
func reportBuckets(tasks []planner.Task, by, missing string) map[string][]planner.Task {
	if by == "owner" {
		return planner.ByPerson(tasks)
	}
	result := make(map[string][]planner.Task)
	for _, task := range tasks {
		key := task.Project
		if key == "" {
			key = missing
		}
		if by == "module" {
			module := task.Module
			if module == "" {
				module = missing
			}
			key += " / " + module
		}
		result[key] = append(result[key], task)
	}
	return result
}

func (w *Workspace) reportTasks(span int, start string) []planner.Task {
	p := planner.Period{Anchor: parseDate(start), Unit: planner.Span(span)}
	if span < 0 || span > int(planner.Year) || p.Anchor.IsZero() || date(p.Start()) != start {
		return nil
	}
	return planner.InPeriod(w.current().Tasks, p, true)
}

// GroupReport preserves the original weekly Markdown format. Cache only a fingerprint
// of report inputs with the AI result so stale citations cannot be reused silently.
func (w *Workspace) GroupReport(span int, start, by, missing string) reportGrouping {
	tasks := w.reportTasks(span, start)
	groups := reportBuckets(tasks, by, missing)
	var text strings.Builder
	hash := sha256.New()
	enc := json.NewEncoder(hash)
	for _, task := range tasks {
		_ = enc.Encode([7]any{task.ID, task.Owner, task.Title(), task.Project, task.Module, date(task.Done), task.Days})
	}
	for _, name := range planner.SortedNames(groups) {
		fmt.Fprintf(&text, "%s：\n\n", name)
		for i, task := range groups[name] {
			fmt.Fprintf(&text, "%d. %s/%s\n", i+1, task.Title(), planner.Days(task.Days))
		}
		text.WriteString("\n")
	}
	return reportGrouping{Text: text.String(), Snapshot: reportSnapshot(tasks), Fingerprint: fmt.Sprintf("%x", hash.Sum(nil))}
}

type exportRequest struct {
	Span                                                int
	Start, By, Text, Extension, Path, Missing, Snapshot string
	Summary, Details, Overview, Final, TaskList, Week   string
	SummaryLabels, DetailLabels                         []string
}

type exportResult struct{ Error, URL string }

// ExportReport renders the same task snapshot the user reviewed, including
// when they explicitly choose to export an older local draft.
func (w *Workspace) ExportReport(_ context.Context, r exportRequest) exportResult {
	if strings.TrimSpace(r.Text) == "" || (r.By != "owner" && r.By != "project" && r.By != "module") || r.Span < 0 || r.Span > 2 || parseDate(r.Start).IsZero() {
		return exportResult{Error: "reportNext.failed"}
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
			return exportResult{Error: "reportNext.failed"}
		}
		period := planner.Period{Anchor: parseDate(r.Start), Unit: planner.Span(r.Span)}
		tasks, ok := readReportRows(r.Snapshot, period)
		if !ok || date(period.Start()) != r.Start {
			return exportResult{Error: "reportNext.failed"}
		}
		data, err = reportWorkbook(r, tasks)
	default:
		return exportResult{Error: "reportNext.failed"}
	}
	if err != nil {
		return exportResult{Error: "reportNext.failed"}
	}
	name := "Hopper-" + []string{"week", "month", "year"}[r.Span] + "-" + r.Start + "." + r.Extension
	link, err := saveReportFile(r.Path, name, mime, data)
	if err != nil {
		return exportResult{Error: "reportNext.failed"}
	}
	return exportResult{URL: link}
}

// Weeks are clipped at both period boundaries, including weekend completions.
func reportWeek(p planner.Period, d time.Time) int {
	return int(planner.Monday(d).Sub(planner.Monday(p.Start())).Hours()/168) + 1
}
