package assistant

import (
	"regexp"
	"slices"
	"strings"
)

var ruleNumber = regexp.MustCompile(`R[1-9][0-9]*`)

// KnownRules requires each design reference to exist in the approved document.
func KnownRules(requirements, design string) bool {
	ids := ruleNumber.FindAllString(design, -1)
	known := ruleNumber.FindAllString(requirements, -1)
	for _, id := range ids {
		if !slices.Contains(known, id) {
			return false
		}
	}
	return len(ids) > 0
}

// A rule includes its continuation lines, examples and later references.
// Unnumbered introductions apply to the document as a whole.
func ruleBlocks(body string) map[string]string {
	result := map[string]string{}
	current := []string{""}
	for _, line := range strings.Split(body, "\n") {
		if ids := ruleNumber.FindAllString(line, -1); len(ids) > 0 {
			current = ids
		}
		for _, id := range current {
			result[id] += line + "\n"
		}
	}
	return result
}

// ChangedRules returns references requiring review, in numeric order.
func ChangedRules(previous, current string) []string {
	before, after := ruleBlocks(previous), ruleBlocks(current)
	var changed []string
	for id, body := range before {
		if id != "" && after[id] != body {
			changed = append(changed, id)
		}
	}
	for id := range after {
		if id != "" && before[id] == "" {
			changed = append(changed, id)
		}
	}
	slices.SortFunc(changed, func(a, b string) int {
		if len(a) != len(b) {
			return len(a) - len(b)
		}
		return strings.Compare(a, b)
	})
	return changed
}

// MergeRule replaces only sections with a single matching ID. Shared text,
// other rules and introductory paragraphs remain owned by the editor.
func MergeRule(draft, proposed, id string) string {
	if ruleNumber.FindString(id) != id || id == "" {
		return draft
	}
	for _, line := range strings.Split(proposed, "\n") {
		ids := ruleNumber.FindAllString(line, -1)
		if len(ids) > 1 && slices.Contains(ids, id) {
			return draft
		}
	}
	replacement := ruleBlocks(proposed)[id]
	if replacement == "" {
		return draft
	}
	var lines []string
	replacing, inserted := false, false
	for _, line := range strings.Split(draft, "\n") {
		if ids := ruleNumber.FindAllString(line, -1); len(ids) > 0 {
			replacing = len(ids) == 1 && ids[0] == id
			if replacing && !inserted {
				lines = append(lines, strings.TrimSuffix(replacement, "\n"))
				inserted = true
			}
		}
		if !replacing {
			lines = append(lines, line)
		}
	}
	return strings.Join(lines, "\n")
}
