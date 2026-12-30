package dispatch

import (
	"context"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/tasks"
)

type Assignments struct {
	db             *store.Session
	undoAssignment *assignmentSnapshot
}

func New(db *store.Session) *Assignments { return &Assignments{db: db} }

type assignment Change
type assignmentReview Review
type recommendation Recommendation

// Assign validates a complete selection against the latest snapshot under the
// writer lock. Tasks and newly introduced directory entries commit together.
func (w *Assignments) Assign(_ context.Context, change assignment) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return "storage.error"
	}
	before := w.db.Current()
	next, key := Apply(before, Change(change))
	if key != "" {
		return key
	}
	if w.db.SaveRecords(next) != nil {
		return "storage.writeError"
	}
	w.undoAssignment = &assignmentSnapshot{before, w.db.Snapshot().Revision}
	return ""
}

// Invalidate the snapshot after any other durable change, including a restore.
type assignmentSnapshot struct {
	before   store.Records
	revision int64
}

func (w *Assignments) UndoAssignment(_ context.Context) string {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return "storage.error"
	}
	u := w.undoAssignment
	if u == nil || u.revision != w.db.Snapshot().Revision {
		return "desk.undoExpired"
	}
	if w.db.SaveRecords(u.before) != nil {
		return "storage.writeError"
	}
	w.undoAssignment = nil
	return ""
}

// CanUndoAssignment reports eligibility only. Undo checks the revision again under lock.
func (w *Assignments) CanUndoAssignment() bool {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	return w.undoAssignment != nil && w.undoAssignment.revision == w.db.Snapshot().Revision
}

// AssignmentPreview uses the same patch and validation as Assign. All totals
// are rebuilt from the proposed snapshot, so moving a task cannot count it twice.
func (w *Assignments) AssignmentPreview(change assignment) assignmentReview {
	if w.db.Failed() {
		return assignmentReview{Error: "storage.error"}
	}
	return assignmentReview(Preview(w.db.Current(), Change(change), planner.Day(time.Now())))
}

// Recommend reads an immutable snapshot. Accepting a proposal only changes the
// caller's draft; Save remains the sole task write boundary.
func (w *Assignments) Recommend(d tasks.Draft) recommendation {
	if w.db.Failed() {
		return recommendation{Error: "unavailable"}
	}
	input := Input{
		ID: d.ID, Container: d.Container, Finished: d.Finished, Depends: d.Depends,
		Headline: d.Headline, Text: d.Text, Project: d.Project, Module: d.Module,
		Owner: d.Owner, Days: d.Days, Plan: d.Plan,
	}
	return recommendation(Recommend(w.db.Current(), input, time.Now()))
}
