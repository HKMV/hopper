package workspace

import (
	"context"
	"math"
	"slices"
	"strconv"
	"strings"
)

// Changed fields are explicit so scheduling a selection never clears assignees
// or dates on other rows. An explicitly empty string clears that field.
type assignment struct {
	TaskIDs                                                          []int
	Owner, Plan, Project, Module, Days                               string
	ChangeOwner, ChangePlan, ChangeProject, ChangeModule, ChangeDays bool
}

// Assign validates a complete selection against the latest snapshot under the
// writer lock. Tasks and newly introduced directory entries commit together.
func (w *Workspace) Assign(_ context.Context, change assignment) string {
	w.writer.Lock()
	defer w.writer.Unlock()
	if w.database == nil || w.failed() {
		return "storage.error"
	}
	before := w.current()
	next, key := applyAssignment(before, change)
	if key != "" {
		return key
	}
	if w.saveRecords(next) != nil {
		return "storage.writeError"
	}
	w.undoAssignment = &assignmentSnapshot{before, w.revision}
	return ""
}

// Invalidate the snapshot after any other durable change, including a restore.
type assignmentSnapshot struct {
	before   records
	revision int64
}

func (w *Workspace) UndoAssignment(_ context.Context) string {
	w.writer.Lock()
	defer w.writer.Unlock()
	if w.database == nil || w.failed() {
		return "storage.error"
	}
	u := w.undoAssignment
	if u == nil || u.revision != w.revision {
		return "desk.undoExpired"
	}
	if w.saveRecords(u.before) != nil {
		return "storage.writeError"
	}
	w.undoAssignment = nil
	return ""
}

func applyAssignment(data records, change assignment) (records, string) {
	if len(change.TaskIDs) == 0 || !(change.ChangeOwner || change.ChangePlan || change.ChangeProject || change.ChangeModule || change.ChangeDays) {
		return data, "inbox.choose"
	}
	var days float64
	if change.ChangeDays && strings.TrimSpace(change.Days) != "" {
		n, err := strconv.ParseFloat(strings.TrimSpace(change.Days), 64)
		if err != nil || math.IsNaN(n) || n < 0 || n > 365 {
			return data, "editor.invalidDays"
		}
		days = n
	}
	plan := parseDate(change.Plan)
	if change.ChangePlan && change.Plan != "" && plan.IsZero() {
		return data, "editor.invalidDate"
	}
	remaining := make(map[int]bool, len(change.TaskIDs))
	for _, id := range change.TaskIDs {
		if id <= 0 || remaining[id] {
			return data, "editor.missing"
		}
		remaining[id] = true
	}
	next := data
	next.Tasks = slices.Clone(data.Tasks)
	for i, task := range next.Tasks {
		if !remaining[task.ID] {
			continue
		}
		delete(remaining, task.ID)
		if task.Container || !task.Done.IsZero() {
			return data, "inbox.unavailable"
		}
		if change.ChangeProject {
			project := strings.TrimSpace(change.Project)
			if task.Project != project {
				task.Module = ""
			}
			task.Project = project
		}
		if change.ChangeModule {
			task.Module = strings.TrimSpace(change.Module)
		}
		if change.ChangeOwner {
			task.Owner = strings.TrimSpace(change.Owner)
		}
		if change.ChangeDays {
			task.Days = days
		}
		if change.ChangePlan {
			task.Plan = plan
		}
		next.Tasks[i] = task
		next.remember(task)
	}
	if len(remaining) > 0 {
		return data, "editor.missing"
	}
	return next, ""
}

// CanUndoAssignment reports eligibility only. Undo checks the revision again under lock.
func (w *Workspace) CanUndoAssignment() bool {
	w.writer.Lock()
	defer w.writer.Unlock()
	return w.undoAssignment != nil && w.undoAssignment.revision == w.revision
}
