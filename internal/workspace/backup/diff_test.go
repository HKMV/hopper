//go:build !js

package backup

import (
	"slices"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

func TestBackupPreviewChanges(t *testing.T) {
	stamp := time.Date(2026, 8, 4, 0, 0, 0, 0, time.UTC)
	before := store.Records{Tasks: []planner.Task{
		{ID: 3, Text: "child", ParentID: 1, Depends: "2", Days: 1.5, Owner: "A", Created: stamp, Plan: stamp},
		{ID: 1, Container: true, Text: "parent & source", Design: `{"ui":{"body":"draft"}}`, Project: "P", Module: "M", Created: stamp},
		{ID: 2, Text: "other", Created: stamp},
	}, Projects: []string{"P", "Empty"}, People: []string{"A", "B"}, Modules: map[string][]string{"P": {"M", "N"}}}
	after := before
	after.Tasks = slices.Clone(before.Tasks)
	after.Tasks[0].Text = "shifted"
	after.Tasks[1].Created = after.Tasks[1].Created.In(time.FixedZone("test", 3600))
	after.Tasks[2] = planner.Task{ID: 9, Text: "new"}
	after.Projects = []string{"P", "New"}
	after.People = []string{"A"}
	after.Modules = map[string][]string{"P": {"M"}}
	diff := Compare(before, after)
	if diff.Added != 1 || diff.Removed != 1 || diff.Changed != 1 || len(diff.Changes) != 7 || diff.BeforePeople != 2 || diff.People != 1 {
		t.Fatal(diff)
	}
	for _, entry := range []backupChange{{"task", "change", "#3 child → shifted"}, {"task", "add", "#9 new"}, {"task", "remove", "#2 other"}, {"module", "remove", "P / N"}, {"person", "remove", "B"}, {"project", "add", "New"}, {"project", "remove", "Empty"}} {
		if !slices.Contains(diff.Changes, entry) {
			t.Error("missing", entry)
		}
	}
}
