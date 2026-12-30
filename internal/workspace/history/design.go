// Package history compares design revisions and merges reviewed report drafts.
package history

import (
	"strings"
)

type History struct{}

// Contiguous lines of the same kind share one native text view.
type designChange struct {
	Kind, Text string
}

// CompareDesign returns a line diff in reading order. Strip shared edges first
// so small edits in long documents are cheap. Fall back to showing both changed
// blocks when a full LCS would consume too much memory or too many UI nodes.
func (w *History) CompareDesign(before, after string) []designChange {
	if before == after {
		return nil
	}
	if before == "" {
		return []designChange{{"add", after}}
	}
	if after == "" {
		return []designChange{{"remove", before}}
	}
	if strings.Count(before, "\n")+strings.Count(after, "\n") > 20000 {
		return []designChange{{"remove", before}, {"add", after}}
	}
	a, b := strings.Split(before, "\n"), strings.Split(after, "\n")
	start := 0
	for start < len(a) && start < len(b) && a[start] == b[start] {
		start++
	}
	end, last := len(a), len(b)
	for end > start && last > start && a[end-1] == b[last-1] {
		end--
		last--
	}
	var result []designChange
	appendLines := func(kind string, lines []string) {
		if len(lines) > 0 {
			result = append(result, designChange{kind, strings.Join(lines, "\n")})
		}
	}
	appendLines("same", a[:start])
	x, y := a[start:end], b[start:last]
	n, m := len(x), len(y)
	const maxCells = 1 << 20
	if n > 0 && m > 0 && (n+1)*(m+1) <= maxCells {
		stride := m + 1
		length := make([]uint16, (n+1)*stride)
		for i := n - 1; i >= 0; i-- {
			for j := m - 1; j >= 0; j-- {
				k := i*stride + j
				if x[i] == y[j] {
					length[k] = 1 + length[k+stride+1]
				} else {
					length[k] = max(length[k+1], length[k+stride])
				}
			}
		}
		i, j := 0, 0
		for i < n && j < m && len(result) < 160 {
			left, right := i, j
			for i < n && j < m && x[i] != y[j] {
				k := i*stride + j
				if length[k+stride] >= length[k+1] {
					i++
				} else {
					j++
				}
			}
			if i == n {
				j = m
			} else if j == m {
				i = n
			}
			appendLines("remove", x[left:i])
			appendLines("add", y[right:j])
			left = i
			for i < n && j < m && x[i] == y[j] {
				i++
				j++
			}
			appendLines("same", x[left:i])
		}
		x, y = x[i:], y[j:]
	}
	appendLines("remove", x)
	appendLines("add", y)
	appendLines("same", a[end:])
	return result
}
