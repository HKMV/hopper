package history

import (
	"cmp"
	"slices"
	"strings"

	"github.com/HKMV/hopper/internal/workspace/reports"
)

type reportChanges reports.Changes

func (w *History) ReportChanges(previous, current, original, edited, latest string) reportChanges {
	out := reportChanges(reports.Compare(previous, current))
	out.Merged, out.CanMerge = w.mergeReport(original, edited, latest)
	return out
}

// Apply disjoint changes in base-line coordinates. Never guess how to combine
// a user rewrite and a regenerated statistic on the same line.
func (w *History) mergeReport(original, edited, latest string) (string, bool) {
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
