package workspace

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

type reportGrouping struct{ Text, Fingerprint string }

// Group by the project and module together: module names are only unique inside a project.
func reportBuckets(tasks []planner.Task, by, missing string) map[string][]planner.Task {
	if by == "owner" {
		return planner.ByPerson(tasks)
	}
	result := make(map[string][]planner.Task)
	for _, task := range tasks {
		key := task.Project
		if key == "" {
			key = missing
		}
		if by == "module" {
			module := task.Module
			if module == "" {
				module = missing
			}
			key += " / " + module
		}
		result[key] = append(result[key], task)
	}
	return result
}

func (w *Workspace) reportTasks(span int, start string) []planner.Task {
	p := planner.Period{Anchor: parseDate(start), Unit: planner.Span(span)}
	if span < 0 || span > int(planner.Year) || p.Anchor.IsZero() || date(p.Start()) != start {
		return nil
	}
	return planner.InPeriod(w.current().Tasks, p, true)
}

// GroupReport preserves the original weekly Markdown format. Cache only a fingerprint
// of report inputs with the AI result so stale citations cannot be reused silently.
func (w *Workspace) GroupReport(span int, start, by, missing string) reportGrouping {
	tasks := w.reportTasks(span, start)
	groups := reportBuckets(tasks, by, missing)
	var text strings.Builder
	hash := sha256.New()
	enc := json.NewEncoder(hash)
	for _, task := range tasks {
		_ = enc.Encode([7]any{task.ID, task.Owner, task.Title(), task.Project, task.Module, date(task.Done), task.Days})
	}
	for _, name := range planner.SortedNames(groups) {
		fmt.Fprintf(&text, "%s：\n\n", name)
		for i, task := range groups[name] {
			fmt.Fprintf(&text, "%d. %s/%s\n", i+1, task.Title(), planner.Days(task.Days))
		}
		text.WriteString("\n")
	}
	return reportGrouping{Text: text.String(), Fingerprint: fmt.Sprintf("%x", hash.Sum(nil))}
}
