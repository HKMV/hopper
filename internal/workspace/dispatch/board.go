package dispatch

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/views"
)

// Board moves preserve dates and existing assignees. Owner is only a fallback
// for cards without an assignee. Validate the resulting dependency graph once
// all moves have been applied, so a prerequisite and its dependent can move
// together in either order without committing a partial result.
type boardMove struct {
	Cards []views.Card
	Stage int
	Owner string
}

func applyBoardMove(before store.Records, move boardMove, day time.Time) (store.Records, string) {
	if move.Stage < int(planner.Pending) || move.Stage > int(planner.Finished) || len(move.Cards) == 0 {
		return before, "inbox.choose"
	}
	positions := make(map[int]int, len(before.Tasks))
	for i, task := range before.Tasks {
		positions[task.ID] = i
	}
	next := before
	next.Tasks = slices.Clone(before.Tasks)
	owner := strings.TrimSpace(move.Owner)
	for _, row := range move.Cards {
		index, ok := positions[row.ID]
		if !ok || row.ID <= 0 {
			return before, "editor.missing"
		}
		delete(positions, row.ID)
		task := before.Tasks[index]
		if task.Container || task.Title() != row.Title || task.Owner != row.Owner || planner.Date(task.Done) != row.Done || planner.Date(task.Plan) != row.Plan || task.Category() != row.Category || planner.Days(task.Days) != row.Days {
			return before, "uxboard.changed"
		}
		switch planner.Stage(move.Stage) {
		case planner.Pending:
			task.Owner = ""
		default:
			if task.Owner == "" {
				task.Owner = owner
			}
			if task.Owner == "" {
				return before, "uxboard.needOwner"
			}
		}
		if planner.Stage(move.Stage) != planner.Finished {
			task.Done = time.Time{}
		} else if task.Done.IsZero() {
			task.Done = day
		}
		next.Tasks[index] = task
		next.Remember(task)
	}
	for i, task := range next.Tasks {
		if !task.Done.Equal(before.Tasks[i].Done) {
			if key := planner.CompletionError(next.Tasks, task); key != "" {
				return before, key
			}
		}
	}
	return next, ""
}

func (w *Assignments) MoveBoard(_ context.Context, move boardMove) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return "storage.error"
	}
	before := w.db.Current()
	next, key := applyBoardMove(before, move, planner.Day(time.Now()))
	if key != "" {
		return key
	}
	if w.db.SaveRecords(next) != nil {
		return "storage.writeError"
	}
	w.undoAssignment = &assignmentSnapshot{before, w.db.Snapshot().Revision}
	return ""
}
