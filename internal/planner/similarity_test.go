package planner

import "testing"

func TestNormalizeText(t *testing.T) {
	if got := NormalizeText(" 订单：UI-2.0，A/ß！ "); got != "订单ui20aß" {
		t.Fatalf("unexpected match key %q", got)
	}
}

func TestSimilarity(t *testing.T) {
	for _, pair := range []struct {
		a, b  string
		score int
	}{
		{"", "", 0}, {"", "订单", 0}, {"单", "单", 100}, {"订单", "订单号", 0},
		{"订单查询", "订单查找", 66}, {"订单查询", "查询订单", 66},
		{"abcabc", "abc", 80}, {"abc", "xyz", 0},
	} {
		a, b := pair.a, pair.b
		forward, reverse := Similarity(a, b), Similarity(b, a)
		if forward != pair.score || reverse != pair.score {
			t.Errorf("Similarity(%q, %q) = %d, reverse = %d, want %d", a, b, forward, reverse, pair.score)
		}
	}
}
