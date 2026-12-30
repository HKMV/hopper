// Package dispatch validates assignments and suggests dates using a read-only workspace snapshot.
package dispatch

import (
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

// Changed fields are explicit so scheduling a selection never clears assignees
// or dates on other rows. An explicitly empty string clears that field.
type Change struct {
	TaskIDs                                                          []int
	Owner, Plan, Project, Module, Days                               string
	ChangeOwner, ChangePlan, ChangeProject, ChangeModule, ChangeDays bool
}

// Apply validates the selection and returns an updated copy without writing it.
func Apply(data store.Records, change Change) (store.Records, string) {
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
	plan := planner.ParseDate(change.Plan)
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
		next.Remember(task)
	}
	if len(remaining) > 0 {
		return data, "editor.missing"
	}
	return next, ""
}
