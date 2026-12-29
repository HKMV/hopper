package planner

import (
	"fmt"
	"slices"
	"strings"
)

func ByPerson(list []Task) map[string][]Task {
	groups := map[string][]Task{}
	for _, t := range list {
		if !t.Container {
			groups[t.Owner] = append(groups[t.Owner], t)
		}
	}
	return groups
}
func ReportText(list []Task) string {
	groups := ByPerson(list)
	var b strings.Builder
	for _, name := range SortedNames(groups) {
		fmt.Fprintf(&b, "%s：\n\n", name)
		for i, t := range groups[name] {
			fmt.Fprintf(&b, "%d. %s/%s\n", i+1, t.Title(), Days(t.Days))
		}
		b.WriteString("\n")
	}
	return b.String()
}
func SortedNames(groups map[string][]Task) []string {
	var names []string
	for name := range groups {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}
