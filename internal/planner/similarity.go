package planner

import (
	"strings"
	"unicode"
)

// NormalizeText produces the matching key stored on split tasks and used in
// local duplicate checks and estimates. Only letters and numbers survive.
func NormalizeText(value string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, value)
}

// Dice similarity on adjacent characters also handles Chinese text without spaces.
func grams(text string) map[string]bool {
	r := []rune(text)
	result := map[string]bool{}
	for i := 1; i < len(r); i++ {
		result[string(r[i-1:i+1])] = true
	}
	return result
}

// Similarity scores two normalized keys from 0 to 100. Empty keys never match.
// Short keys with fewer than two distinct bigrams require an exact match.
func Similarity(a, b string) int {
	if a == "" || b == "" {
		return 0
	}
	if a == b {
		return 100
	}
	x, y := grams(a), grams(b)
	if len(x) < 2 || len(y) < 2 {
		return 0
	}
	common := 0
	for k := range x {
		if y[k] {
			common++
		}
	}
	return 200 * common / (len(x) + len(y))
}
