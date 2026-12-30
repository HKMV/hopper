package workspace

import (
	"cmp"
	"encoding/json"
	"math"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Store only fields used on report sheets. A future export must not mix a
// reviewed draft with newer tasks or retain private task notes and AI prompts.
type reportRow struct {
	ID                                        int
	Title, Owner, Project, Module, Plan, Done string
	Days                                      float64
}

func reportSnapshot(tasks []planner.Task) string {
	rows := make([]reportRow, 0, len(tasks))
	for _, t := range tasks {
		rows = append(rows, reportRow{t.ID, t.Title(), t.Owner, t.Project, t.Module, date(t.Plan), date(t.Done), t.Days})
	}
	b, _ := json.Marshal(rows)
	return string(b)
}

// The source comes from local storage. Reject corrupt or out-of-period rows
// before allocating spreadsheet week columns or writing a destination file.
func readReportRows(snapshot string, period planner.Period) ([]planner.Task, bool) {
	var rows []reportRow
	if err := json.Unmarshal([]byte(snapshot), &rows); err != nil || rows == nil {
		return nil, false
	}
	seen := make(map[int]bool, len(rows))
	tasks := make([]planner.Task, 0, len(rows))
	for _, row := range rows {
		plan, done := parseDate(row.Plan), parseDate(row.Done)
		if row.ID <= 0 || seen[row.ID] || row.Days < 0 || row.Days > 365 || date(plan) != row.Plan || !period.Contains(done) {
			return nil, false
		}
		seen[row.ID] = true
		tasks = append(tasks, planner.Task{ID: row.ID, Headline: row.Title, Owner: row.Owner, Project: row.Project, Module: row.Module, Plan: plan, Done: done, Days: row.Days})
	}
	return tasks, true
}

type reportChanges struct {
	Known, CanMerge         bool
	Added, Removed, Updated int
	Days, Merged            string
}

// Diff on stable task IDs, independently of the localized prose and grouping.
func (w *Workspace) ReportChanges(previous, current, original, edited, latest string) reportChanges {
	var old, now []reportRow
	var out reportChanges
	if json.Unmarshal([]byte(previous), &old) == nil && old != nil && json.Unmarshal([]byte(current), &now) == nil && now != nil {
		out.Known = true
		base := make(map[int]reportRow, len(old))
		var delta float64
		for _, row := range old {
			base[row.ID] = row
			delta -= row.Days
		}
		for _, row := range now {
			delta += row.Days
			if before, found := base[row.ID]; !found {
				out.Added++
			} else if before != row {
				out.Updated++
			}
			delete(base, row.ID)
		}
		out.Removed = len(base)
		delta = math.Round(delta*1e8) / 1e8
		if delta > 0 {
			out.Days = "+"
		}
		if delta == 0 {
			out.Days = "0"
		} else {
			out.Days += planner.Days(delta)
		}
	}
	out.Merged, out.CanMerge = w.mergeReport(original, edited, latest)
	return out
}

// Apply disjoint changes in base-line coordinates. Never guess how to combine
// a user rewrite and a regenerated statistic on the same line.
func (w *Workspace) mergeReport(original, edited, latest string) (string, bool) {
	if latest == "" || original == "" {
		return "", false
	}
	if latest == original || edited == latest {
		return edited, true
	}
	if edited == original {
		return latest, true
	}
	type edit struct {
		start, end int
		lines      []string
	}
	changes := func(next string) []edit {
		var edits []edit
		pos := 0
		for _, part := range w.CompareDesign(original, next) {
			lines := strings.Split(part.Text, "\n")
			if part.Kind == "same" {
				pos += len(lines)
				continue
			}
			if len(edits) == 0 || edits[len(edits)-1].end != pos {
				edits = append(edits, edit{start: pos, end: pos})
			}
			item := &edits[len(edits)-1]
			if part.Kind == "remove" {
				pos += len(lines)
				item.end = pos
			} else {
				item.lines = lines
			}
		}
		return edits
	}
	base := strings.Split(original, "\n")
	edits := append(changes(edited), changes(latest)...)
	// Insertions precede replacements starting on the same line. Competing
	// insertions and overlapping replacements are ambiguous.
	slices.SortFunc(edits, func(a, b edit) int {
		if a.start != b.start {
			return cmp.Compare(a.start, b.start)
		}
		return cmp.Compare(a.end, b.end)
	})
	pos := 0
	var out []string
	for i, e := range edits {
		if e.start < pos || i > 0 && e.start == e.end && edits[i-1].start == e.start {
			return "", false
		}
		out = append(out, base[pos:e.start]...)
		out = append(out, e.lines...)
		pos = e.end
	}
	return strings.Join(append(out, base[pos:]...), "\n"), true
}
