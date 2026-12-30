package dispatch

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/testdb"
	"github.com/HKMV/hopper/internal/workspace/views"
)

func TestBoardMoveAtomic(t *testing.T) {
	w := New(testdb.Open(t, filepath.Join(t.TempDir(), "board.db"), testdb.Empty))
	ctx := context.Background()
	day := planner.Day(time.Now())
	before := store.Records{Tasks: []planner.Task{{ID: 1, Text: "Second", Depends: "2", Plan: day}, {ID: 2, Text: "First", Owner: "Tess", Plan: day}, {ID: 3, Text: "Parent", Container: true}}}
	if err := w.db.SaveRecords(before); err != nil {
		t.Fatal(err)
	}
	view := views.New(w.db)
	rows := view.View(0, 0, planner.Date(day)).Inbox
	for _, move := range []boardMove{{rows[:1], 2, "K"}, {rows[:2], 2, ""}, {rows, 2, "K"}, {append(rows[:1:1], rows[0]), 2, "K"}, {rows[:2], -1, "K"}} {
		if key := w.MoveBoard(ctx, move); key == "" || w.db.Current().Tasks[0].Owner != "" || len(w.db.Current().People) != 0 {
			t.Fatal(move, key)
		}
	}
	if key := w.MoveBoard(ctx, boardMove{rows[:2], 2, "K"}); key != "" {
		t.Fatal(key)
	}
	done := w.db.Current().Tasks
	if done[0].Owner != "K" || done[1].Owner != "Tess" || done[0].Done.IsZero() || done[1].Done.IsZero() || !done[0].Plan.Equal(day) {
		t.Fatal(done)
	}
	if key := w.MoveBoard(ctx, boardMove{rows[:2], 0, ""}); key != "uxboard.changed" {
		t.Fatal(key)
	}
	if key := w.MoveBoard(ctx, boardMove{view.ScheduleCards([]int{2}), 1, ""}); key != "split.reopen" {
		t.Fatal(key)
	}
	if key := w.MoveBoard(ctx, boardMove{view.ScheduleCards([]int{1, 2}), 0, ""}); key != "" {
		t.Fatal(key)
	}
	for _, row := range w.db.Current().Tasks[:2] {
		if row.Status() != planner.Pending || !row.Plan.Equal(day) {
			t.Fatal(row)
		}
	}
	if key := w.UndoAssignment(ctx); key != "" || w.db.Current().Tasks[0].Done.IsZero() {
		t.Fatal(key)
	}
}
