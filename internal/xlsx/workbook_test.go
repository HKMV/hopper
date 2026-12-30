package xlsx

import (
	"strings"
	"testing"
)

func TestColumnLabel(t *testing.T) {
	for n, want := range map[int]string{1: "A", 26: "Z", 27: "AA", 52: "AZ", 703: "AAA"} {
		if got := columnLabel(n); got != want {
			t.Errorf("columnLabel(%d) = %s, want %s", n, got, want)
		}
	}
}

func TestInlineText(t *testing.T) {
	s := Sheet{Widths: []int{12}, Rows: [][]any{{"=A1&<标签>"}}}
	data, err := s.content()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(data, `t="inlineStr"`) || !strings.Contains(data, `=A1&amp;&lt;标签&gt;`) || strings.Contains(data, "<f>") {
		t.Fatal(data)
	}
}

func TestCellLengthLimit(t *testing.T) {
	for _, n := range []int{32767, 32768} {
		s := Sheet{Name: "Report", Widths: []int{12}, Rows: [][]any{{strings.Repeat("字", n)}}}
		if _, err := Encode([]Sheet{s}); (err == nil) != (n == 32767) {
			t.Errorf("length %d: %v", n, err)
		}
	}
}
