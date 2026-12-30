package reports

import (
	"encoding/json"

	"github.com/HKMV/hopper/internal/planner"
)

// Store only fields used on report sheets. A future export must not mix a
// reviewed draft with newer tasks or retain private task notes and AI prompts.
type row struct {
	ID                                        int
	Title, Owner, Project, Module, Plan, Done string
	Days                                      float64
}

func Snapshot(tasks []planner.Task) string {
	rows := make([]row, 0, len(tasks))
	for _, t := range tasks {
		rows = append(rows, row{t.ID, t.Title(), t.Owner, t.Project, t.Module, planner.Date(t.Plan), planner.Date(t.Done), t.Days})
	}
	b, _ := json.Marshal(rows)
	return string(b)
}

// The source comes from local storage. Reject corrupt or out-of-period rows
// before allocating spreadsheet week columns or writing a destination file.
func readRows(snapshot string, period planner.Period) ([]planner.Task, bool) {
	var rows []row
	if err := json.Unmarshal([]byte(snapshot), &rows); err != nil || rows == nil {
		return nil, false
	}
	seen := make(map[int]bool, len(rows))
	tasks := make([]planner.Task, 0, len(rows))
	for _, row := range rows {
		plan, done := planner.ParseDate(row.Plan), planner.ParseDate(row.Done)
		if row.ID <= 0 || seen[row.ID] || row.Days < 0 || row.Days > 365 || planner.Date(plan) != row.Plan || !period.Contains(done) {
			return nil, false
		}
		seen[row.ID] = true
		tasks = append(tasks, planner.Task{ID: row.ID, Headline: row.Title, Owner: row.Owner, Project: row.Project, Module: row.Module, Plan: plan, Done: done, Days: row.Days})
	}
	return tasks, true
}
