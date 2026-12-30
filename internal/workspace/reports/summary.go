package reports

import (
	"context"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

type Reports struct {
	db       *store.Session
	requests *assistant.Requests
}

func New(db *store.Session, requests *assistant.Requests) *Reports {
	return &Reports{db: db, requests: requests}
}

type reportPreview struct {
	Span                                    int
	Start, Language, Model, Endpoint, Error string
	Calls                                   int
	Payloads                                []string
}

type reportSummary struct {
	Error      string
	Highlights []assistant.Highlight
}

// Only the title (or first line), classification and completion date leave
// Hopper. Neither the owner nor the report totals are needed for synthesis.
func reportField(value string) string {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) > 160 {
		return string([]rune(value)[:159]) + "…"
	}
	return value
}

func (w *Reports) reportInput(span int, start, language string) (assistant.ReportInput, reportPreview, assistant.Config) {
	p := w.db.Snapshot().AI
	cfg := assistant.Config{Enabled: p.Enabled, Endpoint: p.Endpoint, Model: p.Model, Key: p.Secret}
	preview := reportPreview{Span: span, Start: start, Language: language, Model: p.Model, Endpoint: p.Endpoint}
	period := planner.Period{Anchor: planner.ParseDate(start), Unit: planner.Span(span)}
	var in assistant.ReportInput
	switch {
	case p.CredentialError:
		preview.Error = "ai.secret"
	case !p.Enabled || p.Model == "":
		preview.Error = "ai.disabled"
	case span < 0 || span > int(planner.Year) || period.Anchor.IsZero() || start != planner.Date(period.Start()) || (language != "English" && language != "简体中文"):
		preview.Error = "report.changed"
	default:
		list := planner.InPeriod(w.db.Current().Tasks, period, true)
		if len(list) == 0 {
			preview.Error = "report.empty"
			break
		}
		slices.SortStableFunc(list, func(a, b planner.Task) int { return a.Done.Compare(b.Done) })
		in = assistant.ReportInput{Period: []string{"weekly", "monthly", "annual"}[span], Start: start, End: planner.Date(period.Step(1).AddDate(0, 0, -1)), Language: language}
		for _, task := range list {
			in.Entries = append(in.Entries, assistant.ReportEntry{ID: task.ID, Title: reportField(task.Title()), Project: reportField(task.Project), Module: reportField(task.Module), Done: planner.Date(task.Done)})
		}
		for _, batch := range in.Batches() {
			preview.Payloads = append(preview.Payloads, batch.Payload())
		}
		preview.Calls = in.Calls()
	}
	return in, preview, cfg
}

func (w *Reports) PreviewReport(span int, start, language string) reportPreview {
	_, preview, _ := w.reportInput(span, start, language)
	return preview
}

func (r reportPreview) matches(other reportPreview) bool {
	return r.Error == "" && other.Error == "" && r.Endpoint == other.Endpoint && r.Model == other.Model && slices.Equal(r.Payloads, other.Payloads)
}

func (w *Reports) GenerateReport(parent context.Context, approved reportPreview) reportSummary {
	in, current, cfg := w.reportInput(approved.Span, approved.Start, approved.Language)
	if current.Error != "" {
		return reportSummary{Error: current.Error}
	}
	if !approved.matches(current) {
		return reportSummary{Error: "report.changed"}
	}
	ctx, done := w.requests.Begin(parent)
	defer done()
	items, err := assistant.Summarize(ctx, cfg, in)
	if err != nil {
		return reportSummary{Error: err.Error()}
	}
	if ctx.Err() != nil {
		return reportSummary{Error: "ai.canceled"}
	}
	if !approved.matches(w.PreviewReport(approved.Span, approved.Start, approved.Language)) {
		return reportSummary{Error: "report.changed"}
	}
	return reportSummary{Highlights: items}
}
