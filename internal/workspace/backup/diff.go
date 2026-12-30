package backup

import (
	"fmt"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

// Only expose the affected rows, not the full archive (which can be 32 MiB).
type backupChange struct{ Kind, Action, Label string }

func Compare(current, next store.Records) Result {
	result := Result{BeforeTasks: len(current.Tasks), BeforeProjects: len(current.Projects), BeforePeople: len(current.People), Tasks: len(next.Tasks), Projects: len(next.Projects), People: len(next.People)}
	add := func(kind, action, label string) {
		result.Changes = append(result.Changes, backupChange{kind, action, label})
	}
	tasks := make(map[int]planner.Task, len(current.Tasks))
	for _, task := range current.Tasks {
		tasks[task.ID] = task
	}
	label := func(task planner.Task) string { return fmt.Sprintf("#%d %s", task.ID, task.Title()) }
	for _, task := range next.Tasks {
		prior, ok := tasks[task.ID]
		delete(tasks, task.ID)
		if !ok {
			result.Added++
			add("task", "add", label(task))
			continue
		}
		// JSON round trips can change a time's Location and strip monotonic ticks.
		prior.Plan, prior.Done, prior.Created = prior.Plan.UTC(), prior.Done.UTC(), prior.Created.UTC()
		task.Plan, task.Done, task.Created = task.Plan.UTC(), task.Done.UTC(), task.Created.UTC()
		if prior != task {
			result.Changed++
			name := label(prior)
			if prior.Title() != task.Title() {
				name += " → " + task.Title()
			}
			add("task", "change", name)
		}
	}
	for _, task := range current.Tasks {
		if _, ok := tasks[task.ID]; ok {
			result.Removed++
			add("task", "remove", label(task))
		}
	}
	directory := func(kind, prefix string, before, after []string) {
		old := make(map[string]bool, len(before))
		for _, v := range before {
			old[v] = true
		}
		for _, v := range after {
			if !old[v] {
				add(kind, "add", prefix+v)
			}
			delete(old, v)
		}
		for _, v := range before {
			if old[v] {
				add(kind, "remove", prefix+v)
			}
		}
		if len(before) == len(after) && len(old) == 0 && !slices.Equal(before, after) {
			add(kind, "reorder", strings.TrimSuffix(prefix, " / "))
		}
	}
	directory("project", "", current.Projects, next.Projects)
	directory("person", "", current.People, next.People)
	seen := map[string]bool{}
	for _, projects := range [][]string{current.Projects, next.Projects} {
		for _, project := range projects {
			if !seen[project] {
				directory("module", project+" / ", current.Modules[project], next.Modules[project])
				seen[project] = true
			}
		}
	}
	return result
}
