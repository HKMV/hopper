// Package reports groups, snapshots and exports reviewed tasks across platforms.
package reports

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

type Grouping struct{ Text, Fingerprint, Snapshot string }

// Group by the project and module together: module names are only unique inside a project.
func buckets(tasks []planner.Task, by, missing string) map[string][]planner.Task {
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

// Group preserves the original weekly Markdown format. Cache only a fingerprint
// of report inputs with the AI result so stale citations cannot be reused silently.
func Group(tasks []planner.Task, by, missing string) Grouping {
	groups := buckets(tasks, by, missing)
	var text strings.Builder
	hash := sha256.New()
	enc := json.NewEncoder(hash)
	for _, task := range tasks {
		_ = enc.Encode([7]any{task.ID, task.Owner, task.Title(), task.Project, task.Module, planner.Date(task.Done), task.Days})
	}
	for _, name := range planner.SortedNames(groups) {
		fmt.Fprintf(&text, "%s：\n\n", name)
		for i, task := range groups[name] {
			fmt.Fprintf(&text, "%d. %s/%s\n", i+1, task.Title(), planner.Days(task.Days))
		}
		text.WriteString("\n")
	}
	return Grouping{Text: text.String(), Snapshot: Snapshot(tasks), Fingerprint: fmt.Sprintf("%x", hash.Sum(nil))}
}
