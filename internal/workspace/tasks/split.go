package tasks

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

// Codes are stable within a proposal even if rows are reordered or omitted.
// Database IDs are assigned only after the complete graph has been validated.
type splitRow struct {
	Code, Title, Body, Acceptance, Reference, Owner, Days, Plan string
	Needs                                                       []string
	Selected                                                    bool
}

type splitHint struct {
	Existing int
	Similar  string
}

type splitReview struct {
	Rows         []splitHint
	Count        int
	Total, Error string
}

// Keep the raw task as the parent. Child work inherits project, source and
// source person, but assignment, estimates and completion belong to each
// individual item.
func evaluateSplit(tasks []planner.Task, parent planner.Task, rows []splitRow) (splitReview, []planner.Task) {
	var review splitReview
	fail := func(code string) (splitReview, []planner.Task) { review.Error = "split." + code; return review, nil }
	if len(rows) == 0 || len(rows) > 40 {
		return fail("limit")
	}
	maxID := parent.ID
	for _, task := range tasks {
		maxID = max(maxID, task.ID)
	}
	known := map[string]int{}
	for _, row := range rows {
		if row.Code == "" || known[row.Code] != 0 {
			return fail("badCode")
		}
		known[row.Code] = -1
	}
	var added []planner.Task
	total := 0.0
	for _, row := range rows {
		title := strings.TrimSpace(row.Title)
		key := planner.NormalizeText(title)
		hint := splitHint{}
		best := 54
		for _, old := range tasks {
			if old.ID == parent.ID || old.Container || old.ID == parent.ParentID {
				continue
			}
			prior := planner.NormalizeText(old.Title())
			same := parent.ID != 0 && old.ParentID == parent.ID
			if key != "" && (same && (key == old.Origin || key == prior) || old.Project == parent.Project && old.Module == parent.Module && prior == key) {
				hint.Existing = old.ID
				hint.Similar = old.Title()
				break
			}
			if score := planner.Similarity(key, prior); score > best {
				best = score
				hint.Similar = "#" + strconv.Itoa(old.ID) + " · " + old.Title()
			}
		}
		review.Rows = append(review.Rows, hint)
		if hint.Existing != 0 {
			known[row.Code] = hint.Existing
			continue
		}
		if !row.Selected {
			continue
		}
		if key == "" || strings.ContainsAny(title, "\n\r") || len(title) > 512 {
			return fail("titleError")
		}
		for _, other := range added {
			if other.Origin == key {
				return fail("duplicate")
			}
		}
		var days float64
		if raw := strings.TrimSpace(row.Days); raw != "" {
			n, err := strconv.ParseFloat(raw, 64)
			if err != nil || math.IsNaN(n) || n <= 0 || n > 365 {
				return fail("daysError")
			}
			days = n
		}
		plan := planner.ParseDate(row.Plan)
		if row.Plan != "" && plan.IsZero() {
			return fail("dateError")
		}
		maxID++
		known[row.Code] = maxID
		body := strings.TrimSpace(row.Body)
		if body == "" {
			body = title
		}
		added = append(added, planner.Task{ID: maxID, ParentID: parent.ID, Origin: key, Headline: title, Text: body, Acceptance: strings.TrimSpace(row.Acceptance), Reference: strings.TrimSpace(row.Reference), Owner: strings.TrimSpace(row.Owner), Days: days, Plan: plan, Project: parent.Project, Module: parent.Module, Source: parent.Source, SourcePerson: parent.SourcePerson, Created: time.Now()})
		total += days
	}
	review.Total = planner.Days(total)
	review.Count = len(added)
	if len(added) == 0 {
		return fail("nothing")
	}
	edges := map[int][]int{}
	byID := map[int]*planner.Task{}
	for i := range added {
		byID[added[i].ID] = &added[i]
	}
	for _, row := range rows {
		id := known[row.Code]
		child := byID[id]
		if child == nil {
			continue
		}
		if len(row.Needs) > 40 {
			return fail("missing")
		}
		for _, ref := range row.Needs {
			dep := known[ref]
			if dep <= 0 {
				return fail("missing")
			}
			if dep == id {
				return fail("cycle")
			}
			if !slices.Contains(edges[id], dep) {
				edges[id] = append(edges[id], dep)
			}
		}
		var ids []string
		for _, dep := range edges[id] {
			ids = append(ids, strconv.Itoa(dep))
		}
		child.Depends = strings.Join(ids, ",")
	}
	state := map[int]int{}
	var visit func(int) bool
	visit = func(id int) bool {
		if state[id] != 0 {
			return state[id] == 2
		}
		state[id] = 1
		for _, dep := range edges[id] {
			if !visit(dep) {
				return false
			}
		}
		state[id] = 2
		return true
	}
	for id := range edges {
		if !visit(id) {
			return fail("cycle")
		}
	}
	return review, added
}

func (w *Tasks) ReviewSplit(d draft, rows []splitRow) splitReview {
	parent := planner.Task{ID: d.ID, Project: strings.TrimSpace(d.Project), Module: strings.TrimSpace(d.Module)}
	out, _ := evaluateSplit(w.db.Current().Tasks, parent, rows)
	return out
}

func createChildren(data store.Records, id int, rows []splitRow) (store.Records, string) {
	for i, parent := range data.Tasks {
		if parent.ID != id {
			continue
		}
		review, added := evaluateSplit(data.Tasks, parent, rows)
		if review.Error != "" {
			return data, review.Error
		}
		data.Tasks[i].Container = true
		for _, child := range added {
			data.Remember(child)
		}
		data.Tasks = append(added, data.Tasks...)
		return data, ""
	}
	return data, "editor.missing"
}

func (w *Tasks) LinkedWork(id int) []string {
	tasks := w.db.Current().Tasks
	var root planner.Task
	for _, t := range tasks {
		if t.ID == id {
			root = t
			break
		}
	}
	if root.ID == 0 {
		return nil
	}
	var lines []string
	for _, t := range tasks {
		if t.ID == root.ParentID || t.ParentID == id || slices.Contains(planner.Prerequisites(root.Depends), t.ID) || slices.Contains(planner.Prerequisites(t.Depends), id) {
			prefix := "○ "
			if !t.Done.IsZero() {
				prefix = "✓ "
			}
			line := prefix + "#" + strconv.Itoa(t.ID) + " · " + t.Title()
			if t.Depends != "" {
				line += " ← #" + strings.ReplaceAll(t.Depends, ",", ", #")
			}
			lines = append(lines, line)
		}
	}
	return lines
}
