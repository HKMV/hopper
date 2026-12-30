package history

import (
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/reports"
)

func TestReportChangeSummary(t *testing.T) {
	w := new(History)
	rows := []planner.Task{{ID: 1, Text: "Title\nprivate details", Days: 1, Design: "private design"}, {ID: 2, Days: 2}, {ID: 3, Days: 1}}
	old := reports.Snapshot(rows)
	if strings.Contains(old, "private") {
		t.Fatal("snapshot contains unused details")
	}
	rows[0].Plan = planner.ParseDate("2026-12-15")
	rows[1] = planner.Task{ID: 4, Days: 3.5}
	now := reports.Snapshot(rows)
	diff := w.ReportChanges(old, now, "text", "edited", "text")
	if !diff.Known || diff.Added != 1 || diff.Removed != 1 || diff.Updated != 1 || diff.Days != "+1.5" || !diff.CanMerge || diff.Merged != "edited" {
		t.Fatal(diff)
	}
	if legacy := w.ReportChanges("", now, "text", "edited", "text"); legacy.Known {
		t.Fatal("manufactured counts for a legacy draft")
	}
}

func TestReportMerge(t *testing.T) {
	w := new(History)
	for _, tc := range []struct {
		original, edited, latest, expected string
		ok                                 bool
	}{
		{"stats\nfirst\nsecond", "stats\nrevised\nsecond", "new stats\nfirst\nsecond\nthird", "new stats\nrevised\nsecond\nthird", true},
		{"stats\nfirst", "intro\nstats\nfirst\nnotes", "new stats\nother", "intro\nnew stats\nother\nnotes", true},
		{"a\nb", "a", "x\nb", "x", true},
		{"a\nb", "a\nx", "a\ny", "", false},
		{"a\nb", "a\nx\nb", "a\ny\nb", "", false},
		{"a", "b", "", "", false},
	} {
		if got, ok := w.mergeReport(tc.original, tc.edited, tc.latest); got != tc.expected || ok != tc.ok {
			t.Fatalf("%+v: got %q %v", tc, got, ok)
		}
	}
}
