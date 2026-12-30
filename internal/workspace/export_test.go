//go:build !js && !android && !ios

package workspace

import (
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
)

func TestReportExports(t *testing.T) {
	w := &Workspace{database: &database{data: records{Tasks: []planner.Task{
		{ID: 1, Owner: "A", Project: "P", Module: "Orders", Text: "=1+2", Done: parseDate("2026-11-01"), Days: 1.5},
		{ID: 2, Owner: "B", Project: "Q", Module: "Orders", Text: "B & <C>", Done: parseDate("2026-11-30"), Days: .5},
		{ID: 3, Owner: "B", Text: "ignore", Done: parseDate("2026-12-01")},
		{ID: 4, Owner: "C", Text: "ignore", Container: true, Done: parseDate("2026-11-15")},
	}}}}
	const start = "2026-11-01"
	owner := w.GroupReport(1, start, "owner", "Other")
	if owner.Text != w.View(3, 1, start).Report || strings.Contains(owner.Text, "ignore") {
		t.Fatal(owner)
	}
	modules := w.GroupReport(1, start, "module", "Other")
	if modules.Fingerprint != owner.Fingerprint || modules.Text != "P / Orders：\n\n1. =1+2/1.5\n\nQ / Orders：\n\n1. B & <C>/0.5\n\n" {
		t.Fatal(modules)
	}
}
