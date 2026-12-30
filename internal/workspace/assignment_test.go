package workspace

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func TestAssignmentAtomicSelection(t *testing.T) {
	path := filepath.Join(t.TempDir(), "assign.db")
	get := func(string) (string, bool, error) { return "", false, nil }
	w := &Workspace{database: testDB(t, path, get)}
	ctx := context.Background()
	data := records{Tasks: []planner.Task{{ID: 1, Text: "A", Project: "Alpha", Module: "Legacy", Owner: "One", Days: 2, Design: "original"}, {ID: 2, Text: "B", Owner: "Two", ParentID: 3, Depends: "1"}, {ID: 3, Text: "Root", Container: true}, {ID: 4, Text: "Done", Owner: "Two", Done: time.Now()}}}
	if err := w.saveRecords(data); err != nil {
		t.Fatal(err)
	}
	for _, ids := range [][]int{{1, 3}, {1, 4}, {1, 99}, {1, 1}, {}} {
		if w.Assign(ctx, assignment{TaskIDs: ids, ChangeOwner: true, Owner: "New"}) == "" || w.current().Tasks[0].Owner != "One" || len(w.current().People) > 0 {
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
	got := w.current().Tasks
	if got[0].Owner != "One" || got[1].Owner != "Two" || got[0].Module != "" || got[0].Design != "original" || got[0].Days != 2 || got[1].Depends != "1" || data.Tasks[0].Project != "Alpha" {
		t.Fatal(got)
	}
	if key := w.Assign(ctx, assignment{TaskIDs: []int{1, 2}, ChangeOwner: true, Owner: "  New "}); key != "" {
		t.Fatal(key)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := testDB(t, path, get).current()
	for _, task := range reopened.Tasks[:2] {
		if task.Owner != "New" || date(task.Plan) != "2030-01-02" {
			t.Fatal(task)
		}
	}
}

func TestInboxDetails(t *testing.T) {
	now := time.Now()
	old := planner.Day(now.AddDate(0, 0, -10))
	w := Workspace{database: &database{data: records{Tasks: []planner.Task{{ID: 1, Container: true}, {ID: 2, ParentID: 1, Created: now, Depends: "3", Plan: old}, {ID: 3, ParentID: 1}, {ID: 4, ParentID: 1, Done: now}}}}}
	v := w.View(0, 0, "")
	if len(v.Inbox) != 4 || v.Inbox[0].Completed != 1 || v.Inbox[0].ChildCount != 3 || !v.Inbox[1].Today || v.Inbox[1].Blocked != 3 || !v.Inbox[1].Overdue {
		t.Fatal(v.Inbox)
	}
}

func TestUndoAssignmentVersionAndDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "undo.db")
	get := func(string) (string, bool, error) { return "", false, nil }
	w := &Workspace{database: testDB(t, path, get)}
	ctx := context.Background()
	initial := records{Tasks: []planner.Task{{ID: 1, Text: "A", Days: 1.5}, {ID: 2, Text: "B", Days: 2}}}
	if err := w.saveRecords(initial); err != nil {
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
	if got := w.current(); got.Tasks[0].Days != 0.5 || len(got.People) != 1 || len(got.Projects) != 1 {
		t.Fatal(got)
	}
	if msg := w.UndoAssignment(ctx); msg != "" {
		t.Fatal(msg)
	}
	if msg := w.UndoAssignment(ctx); msg != "desk.undoExpired" {
		t.Fatal(msg)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	w = &Workspace{database: testDB(t, path, get)}
	if got := w.current(); len(got.People) != 0 || len(got.Projects) != 0 || got.Tasks[0].Days != 1.5 || got.Tasks[1].Days != 2 || got.Tasks[0].Owner != "" || got.Tasks[1].Module != "" {
		t.Fatal(got)
	}
	if msg := w.Assign(ctx, change); msg != "" {
		t.Fatal(msg)
	}
	if r := w.Save(ctx, draft{ID: 2, Text: "newer"}, 0); r.Error != "" {
		t.Fatal(r.Error)
	}
	if msg := w.UndoAssignment(ctx); msg != "desk.undoExpired" || w.Edit(2).Text != "newer" {
		t.Fatal(msg, w.Edit(2))
	}
}
