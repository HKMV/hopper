package workspace

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func TestBoardMoveAtomic(t *testing.T) {
	w := &Workspace{database: testDB(t, filepath.Join(t.TempDir(), "board.db"), func(string) (string, bool, error) { return "", false, nil })}
	ctx := context.Background()
	day := planner.Day(time.Now())
	before := records{Tasks: []planner.Task{{ID: 1, Text: "Second", Depends: "2", Plan: day}, {ID: 2, Text: "First", Owner: "Tess", Plan: day}, {ID: 3, Text: "Parent", Container: true}}}
	if err := w.saveRecords(before); err != nil {
		t.Fatal(err)
	}
	rows := cards(before.Tasks)
	for _, move := range []boardMove{{rows[:1], 2, "K"}, {rows[:2], 2, ""}, {rows, 2, "K"}, {append(rows[:1:1], rows[0]), 2, "K"}, {rows[:2], -1, "K"}} {
		if key := w.MoveBoard(ctx, move); key == "" || w.current().Tasks[0].Owner != "" || len(w.current().People) != 0 {
			t.Fatal(move, key)
		}
	}
	if key := w.MoveBoard(ctx, boardMove{rows[:2], 2, "K"}); key != "" {
		t.Fatal(key)
	}
	done := w.current().Tasks
	if done[0].Owner != "K" || done[1].Owner != "Tess" || done[0].Done.IsZero() || done[1].Done.IsZero() || !done[0].Plan.Equal(day) {
		t.Fatal(done)
	}
	if key := w.MoveBoard(ctx, boardMove{rows[:2], 0, ""}); key != "uxboard.changed" {
		t.Fatal(key)
	}
	if key := w.MoveBoard(ctx, boardMove{cards(done[1:2]), 1, ""}); key != "split.reopen" {
		t.Fatal(key)
	}
	if key := w.MoveBoard(ctx, boardMove{cards(done[:2]), 0, ""}); key != "" {
		t.Fatal(key)
	}
	for _, row := range w.current().Tasks[:2] {
		if row.Status() != planner.Pending || !row.Plan.Equal(day) {
			t.Fatal(row)
		}
	}
	if key := w.UndoAssignment(ctx); key != "" || w.current().Tasks[0].Done.IsZero() {
		t.Fatal(key)
	}
}
