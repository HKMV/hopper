package workspace

import (
	"reflect"
	"strings"
	"testing"
)

func TestCompareDesign(t *testing.T) {
	w := &Workspace{database: &database{}}
	for _, tc := range []struct {
		before, after string
		want          []designChange
	}{
		{"a", "a", nil},
		{"", "新增", []designChange{{"add", "新增"}}},
		{"旧版", "", []designChange{{"remove", "旧版"}}},
		{"a\nb\nc\nd\ne", "a\n新\nc\ne", []designChange{{"same", "a"}, {"remove", "b"}, {"add", "新"}, {"same", "c"}, {"remove", "d"}, {"same", "e"}}},
		{"a", "a\n", []designChange{{"same", "a"}, {"add", ""}}},
	} {
		if got := w.CompareDesign(tc.before, tc.after); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%q -> %q = %#v", tc.before, tc.after, got)
		}
	}
}

func TestCompareDesignLarge(t *testing.T) {
	for _, n := range []int{200, 5000, 15000} {
		before, after := strings.Repeat("old\nkeep\n", n), strings.Repeat("new\nkeep\n", n)
		changes := new(Workspace).CompareDesign(before, after)
		if len(changes) > 165 {
			t.Fatalf("too many views: %d", len(changes))
		}
		var a, b []string
		for _, c := range changes {
			if c.Kind != "add" {
				a = append(a, c.Text)
			}
			if c.Kind != "remove" {
				b = append(b, c.Text)
			}
		}
		if strings.Join(a, "\n") != before || strings.Join(b, "\n") != after {
			t.Fatal("lost text")
		}
	}
}

func TestDesignHistoryStaysLocal(t *testing.T) {
	w := &Workspace{database: &database{}}
	d := draft{Text: "order", Design: `{"requirements":{"history":[{"body":"LOCAL_HISTORY"}],"undo":{"body":"LOCAL_DRAFT"}}}`}
	data := w.DesignPayload(d, requestData{Kind: "requirements", Language: "en", Previous: "current"})
	if !strings.Contains(data, "current") || strings.Contains(data, "LOCAL_") {
		t.Fatal(data)
	}
}
