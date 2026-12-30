package planner

import (
	"slices"
	"strconv"
	"strings"
)

// Prerequisites returns the numeric task IDs in the order stored in Depends.
func Prerequisites(raw string) []int {
	var ids []int
	for _, item := range strings.Split(raw, ",") {
		if id, err := strconv.Atoi(item); err == nil {
			ids = append(ids, id)
		}
	}
	return ids
}

// CompletionError checks prerequisites when completing or reopening a task.
func CompletionError(tasks []Task, edited Task) string {
	if edited.ID == 0 {
		return ""
	}
	if !edited.Done.IsZero() {
		for _, id := range Prerequisites(edited.Depends) {
			if !slices.ContainsFunc(tasks, func(t Task) bool { return t.ID == id && !t.Done.IsZero() }) {
				return "split.blocked"
			}
		}
	} else {
		for _, t := range tasks {
			if !t.Done.IsZero() && slices.Contains(Prerequisites(t.Depends), edited.ID) {
				return "split.reopen"
			}
		}
	}
	return ""
}
