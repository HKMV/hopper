package dispatch

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/tasks"
	"github.com/HKMV/hopper/internal/workspace/testdb"
)

func TestAssignmentAtomicSelection(t *testing.T) {
	path := filepath.Join(t.TempDir(), "assign.db")
	w := New(testdb.Open(t, path, testdb.Empty))
	ctx := context.Background()
	data := store.Records{Tasks: []planner.Task{{ID: 1, Text: "A", Project: "Alpha", Module: "Legacy", Owner: "One", Days: 2, Design: "original"}, {ID: 2, Text: "B", Owner: "Two", ParentID: 3, Depends: "1"}, {ID: 3, Text: "Root", Container: true}, {ID: 4, Text: "Done", Owner: "Two", Done: time.Now()}}}
	if err := w.db.SaveRecords(data); err != nil {
		t.Fatal(err)
	}
	for _, ids := range [][]int{{1, 3}, {1, 4}, {1, 99}, {1, 1}, {}} {
		if w.Assign(ctx, assignment{TaskIDs: ids, ChangeOwner: true, Owner: "New"}) == "" || w.db.Current().Tasks[0].Owner != "One" || len(w.db.Current().People) > 0 {
			t.Fatal("partial or invalid write", ids)
		}
	}
	if key := w.Assign(ctx, assignment{TaskIDs: []int{1, 2}, ChangePlan: true, Plan: "2030-02-30"}); key != "editor.invalidDate" {
		t.Fatal(key)
	}
	if key := w.Assign(ctx, assignment{TaskIDs: []int{1, 2}, ChangePlan: true, Plan: "2030-01-02"}); key != "" {
		t.Fatal(key)
	}
	if key := w.Assign(ctx, assignment{TaskIDs: []int{1}, ChangeProject: true, Project: "Beta"}); key != "" {
		t.Fatal(key)
	}
	got := w.db.Current().Tasks
	if got[0].Owner != "One" || got[1].Owner != "Two" || got[0].Module != "" || got[0].Design != "original" || got[0].Days != 2 || got[1].Depends != "1" || data.Tasks[0].Project != "Alpha" {
		t.Fatal(got)
	}
	if key := w.Assign(ctx, assignment{TaskIDs: []int{1, 2}, ChangeOwner: true, Owner: "  New "}); key != "" {
		t.Fatal(key)
	}
	if err := w.db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := testdb.Open(t, path, testdb.Empty).Current()
	for _, task := range reopened.Tasks[:2] {
		if task.Owner != "New" || planner.Date(task.Plan) != "2030-01-02" {
			t.Fatal(task)
		}
	}
}

func TestUndoAssignmentVersionAndDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "undo.db")
	w := New(testdb.Open(t, path, testdb.Empty))
	ctx := context.Background()
	initial := store.Records{Tasks: []planner.Task{{ID: 1, Text: "A", Days: 1.5}, {ID: 2, Text: "B", Days: 2}}}
	if err := w.db.SaveRecords(initial); err != nil {
		t.Fatal(err)
	}
	change := assignment{TaskIDs: []int{1, 2}, ChangeOwner: true, Owner: "Lin", ChangeProject: true, Project: "ERP", ChangeModule: true, Module: "Stock", ChangeDays: true, Days: "0.5"}
	for _, value := range []string{"NaN", "-1", "+Inf", "366", "invalid"} {
		invalid := change
		invalid.Days = value
		if msg := w.Assign(ctx, invalid); msg != "editor.invalidDays" {
			t.Fatal(value, msg)
		}
	}
	if msg := w.Assign(ctx, change); msg != "" {
		t.Fatal(msg)
	}
	if got := w.db.Current(); got.Tasks[0].Days != 0.5 || len(got.People) != 1 || len(got.Projects) != 1 {
		t.Fatal(got)
	}
	if msg := w.UndoAssignment(ctx); msg != "" {
		t.Fatal(msg)
	}
	if msg := w.UndoAssignment(ctx); msg != "desk.undoExpired" {
		t.Fatal(msg)
	}
	if err := w.db.Close(); err != nil {
		t.Fatal(err)
	}
	w = New(testdb.Open(t, path, testdb.Empty))
	if got := w.db.Current(); len(got.People) != 0 || len(got.Projects) != 0 || got.Tasks[0].Days != 1.5 || got.Tasks[1].Days != 2 || got.Tasks[0].Owner != "" || got.Tasks[1].Module != "" {
		t.Fatal(got)
	}
	if msg := w.Assign(ctx, change); msg != "" {
		t.Fatal(msg)
	}
	editor := tasks.New(w.db, nil)
	if r := editor.Save(ctx, tasks.Draft{ID: 2, Text: "newer"}, 0); r.Error != "" {
		t.Fatal(r.Error)
	}
	if msg := w.UndoAssignment(ctx); msg != "desk.undoExpired" || editor.Edit(2).Text != "newer" {
		t.Fatal(msg, editor.Edit(2))
	}
}

func TestRecommendPreviewIsReadOnly(t *testing.T) {
	w := New(testdb.Open(t, ":memory:", testdb.Empty))
	if r := w.Recommend(tasks.Draft{Text: "test", Owner: "A", Plan: "2099-02-02", Days: "2"}); r.Error != "" || len(r.Options) != 1 || r.Options[0].Owner != "A" || r.Options[0].Plan != "2099-02-02" {
		t.Fatal(r)
	}
	if len(w.db.Current().People) != 0 || len(w.db.Current().Tasks) != 0 || w.db.Snapshot().Revision != 0 {
		t.Fatal("preview changed the workspace")
	}
}
