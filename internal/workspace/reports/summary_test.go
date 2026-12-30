package reports

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/studio"
	"github.com/HKMV/hopper/internal/workspace/testdb"
	"github.com/HKMV/hopper/internal/workspace/views"
	"github.com/nsgo-dev/nsgo/core"
)

func TestReportScope(t *testing.T) {
	db := testdb.Seed(t, store.Records{People: []string{"private-person"}, Tasks: []planner.Task{
		{ID: 7, Text: "First line\nprivate-body", Done: planner.ParseDate("2025-12-31"), Owner: "private-person", Source: "private-source", Design: "private-design", Project: "Store", Module: "Orders", Days: 1.5, ParentID: 8},
		{ID: 8, Text: "private-parent", Container: true, Done: planner.ParseDate("2025-12-31"), Days: 9},
		{ID: 9, Text: "private-unfinished", Plan: planner.ParseDate("2025-12-31")},
		{ID: 10, Text: "private-detail", Headline: "Delivery", Done: planner.ParseDate("2026-01-01"), Days: 2},
		{ID: 11, Text: "Search", Done: planner.ParseDate("2025-12-01"), Days: 3},
		{ID: 12, Text: "Integration", Done: planner.ParseDate("2025-01-01"), Days: 4},
		{ID: 13, Text: "private-outside", Done: planner.ParseDate("2026-01-05")},
	}})
	if err := db.SaveModel(store.ModelPreferences{Enabled: true, Endpoint: "https://models.invalid", Model: "alpha", Secret: "private-key"}); err != nil {
		t.Fatal(err)
	}
	w := New(db, new(assistant.Requests))
	for i, want := range []struct {
		period, start, end, days string
		ids                      []int
	}{
		{"weekly", "2025-12-29", "2026-01-04", "3.5", []int{7, 10}},
		{"monthly", "2025-12-01", "2025-12-31", "4.5", []int{11, 7}},
		{"annual", "2025-01-01", "2025-12-31", "8.5", []int{12, 11, 7}},
	} {
		v := views.New(db).View(3, i, "2025-12-31")
		preview := w.PreviewReport(i, v.ReportStart, "简体中文")
		if preview.Error != "" || preview.Calls != 1 || len(preview.Payloads) != 1 || v.Days != want.days || v.Count != len(want.ids) {
			t.Fatalf("%s preview mismatch: %+v", want.period, preview)
		}
		payload := preview.Payloads[0]
		if strings.Contains(payload, "private") || !strings.Contains(payload, "First line") || !strings.Contains(payload, "Orders") {
			t.Fatal("report disclosure error", payload)
		}
		var in assistant.ReportInput
		if json.Unmarshal([]byte(payload), &in) != nil || in.Start != want.start || in.End != want.end || in.Period != want.period || in.Language != "简体中文" {
			t.Fatal(payload)
		}
		var ids []int
		for _, entry := range in.Entries {
			ids = append(ids, entry.ID)
		}
		if !slices.Equal(ids, want.ids) {
			t.Fatal(ids)
		}
	}
	if p := w.PreviewReport(2, "2023-01-01", "English"); p.Error != "report.empty" || len(p.Payloads) > 0 {
		t.Fatal(p)
	}
	if p := w.PreviewReport(3, "2025-01-01", "English"); p.Error != "report.changed" {
		t.Fatal(p)
	}
	if reportField(strings.Repeat("字", 161)) != strings.Repeat("字", 159)+"…" {
		t.Fatal("report field not clipped cleanly")
	}
}

func TestReportApprovalAndCancellation(t *testing.T) {
	var calls atomic.Int32
	started := make(chan struct{}, 2)
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		started <- struct{}{}
		select {
		case <-r.Context().Done():
			return
		case <-release:
		}
		fmt.Fprintf(rw, `{"choices":[{"message":{"content":%q}}]}`, `{"highlights":[{"text":"Updated","ids":[9]}]}`)
	}))
	defer server.Close()
	finish := sync.OnceFunc(func() { close(release) })
	defer finish()
	db := testdb.Seed(t, store.Records{Tasks: []planner.Task{{ID: 9, Text: "Original", Done: planner.ParseDate("2026-01-02")}}})
	if err := db.SaveModel(store.ModelPreferences{Enabled: true, Endpoint: server.URL, Model: "alpha"}); err != nil {
		t.Fatal(err)
	}
	w := New(db, new(assistant.Requests))
	preview := w.PreviewReport(2, "2026-01-01", "English")
	for _, change := range []func(*reportPreview){func(p *reportPreview) { p.Model = "beta" }, func(p *reportPreview) { p.Endpoint += "/other" }, func(p *reportPreview) { p.Payloads = []string{"other"} }} {
		altered := preview
		change(&altered)
		if r := w.GenerateReport(t.Context(), altered); r.Error != "report.changed" || calls.Load() != 0 {
			t.Fatal(r)
		}
	}
	done := make(chan reportSummary, 1)
	start := func() {
		go func() { done <- w.GenerateReport(t.Context(), preview) }()
		select {
		case <-started:
		case <-time.After(3 * time.Second):
			t.Fatal("request not received")
		}
	}
	start()
	studio.New(db, w.requests, "", core.Secrets{}).CancelAI()
	select {
	case r := <-done:
		if r.Error != "ai.canceled" || len(r.Highlights) != 0 {
			t.Fatal(r)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("request not canceled")
	}
	start()
	if err := db.SaveRecords(store.Records{Tasks: []planner.Task{{ID: 9, Text: "Changed", Done: planner.ParseDate("2026-01-02")}}}); err != nil {
		t.Fatal(err)
	}
	finish()
	select {
	case r := <-done:
		if r.Error != "report.changed" || len(r.Highlights) != 0 {
			t.Fatal(r)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("outdated result did not finish")
	}
}
