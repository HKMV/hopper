package tasks

import (
	"encoding/json"
	"slices"
	"strconv"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Only return matched excerpts. Model prompts, superseded revisions and draft
// metadata do not belong in the search results.
type searchHit struct {
	ID             int
	Title, Excerpt string
}

func excerpt(text, term string) string {
	if text == "" {
		return ""
	}
	lower := strings.ToLower(text)
	index := strings.Index(lower, term)
	if index < 0 {
		return ""
	}
	start := len([]rune(lower[:index]))
	end := start + len([]rune(term))
	chars := []rune(text)
	a, b := max(0, start-16), min(len(chars), end+42)
	value := strings.Join(strings.Fields(string(chars[a:b])), " ")
	if a > 0 {
		value = "…" + value
	}
	if b < len(chars) {
		value += "…"
	}
	return value
}

func matchTask(task planner.Task, term string) (string, bool) {
	for _, label := range []string{task.Title(), task.Category(), task.Owner, task.Source, task.SourcePerson, "#" + strconv.Itoa(task.ID)} {
		if strings.Contains(strings.ToLower(label), term) {
			return "", true
		}
	}
	for _, field := range []string{task.Text, task.Acceptance, task.Reference} {
		if value := excerpt(field, term); value != "" {
			return value, true
		}
	}
	if task.Design != "" {
		type doc struct{ Body, Approved string }
		var design struct{ Requirements, Technical, UX, UI doc }
		if json.Unmarshal([]byte(task.Design), &design) == nil {
			for _, part := range []doc{design.Requirements, design.Technical, design.UX, design.UI} {
				for _, text := range []string{part.Body, part.Approved} {
					if value := excerpt(text, term); value != "" {
						return value, true
					}
				}
			}
		}
	}
	return "", false
}

func (w *Tasks) SearchRequests(query string) []searchHit {
	term := strings.ToLower(strings.TrimSpace(query))
	if term == "" {
		return nil
	}
	var hits []searchHit
	for _, task := range w.db.Current().Tasks {
		if value, ok := matchTask(task, term); ok {
			hits = append(hits, searchHit{ID: task.ID, Title: task.Title(), Excerpt: value})
		}
	}
	return hits
}

// Search stays local. Only task identifiers and a short, attributed comparison are returned.
func (w *Tasks) SimilarRequests(d draft) []string {
	type match struct {
		score int
		label string
	}
	var hits []match
	query := planner.NormalizeText(d.Text)
	if query == "" {
		return nil
	}
	headline := planner.NormalizeText(d.Headline)
	for _, t := range w.db.Current().Tasks {
		if t.ID == d.ID || t.ParentID != 0 {
			continue
		}
		title := planner.NormalizeText(t.Title())
		score := max(
			planner.Similarity(query, planner.NormalizeText(t.Text)),
			planner.Similarity(query, title),
			planner.Similarity(headline, title),
		)
		if score >= 55 {
			hits = append(hits, match{score, "#" + strconv.Itoa(t.ID) + " · " + strconv.Itoa(score) + "% · " + t.Category() + " · " + t.Title()})
		}
	}
	slices.SortStableFunc(hits, func(a, b match) int { return b.score - a.score })
	var result []string
	for _, hit := range hits[:min(5, len(hits))] {
		result = append(result, hit.label)
	}
	return result
}
