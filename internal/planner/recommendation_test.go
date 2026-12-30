package planner

import (
	"testing"
	"time"
)

func TestRecommendationSlotRespectsWeekAndLoad(t *testing.T) {
	monday := time.Date(2027, 1, 4, 0, 0, 0, 0, time.UTC)
	day := func(n int) time.Time { return monday.AddDate(0, 0, n) }
	tasks := []Task{
		{ID: 1, Owner: "A", Plan: day(0), Days: 4}, // editing
		{ID: 2, Owner: "A", Plan: day(0), Days: 5, Container: true},
		{ID: 3, Owner: "A", Plan: day(0), Days: 1.5, Done: day(1)},
		{ID: 4, Owner: "A", Plan: day(3), Days: 1},
		{ID: 5, Owner: "Z", Plan: day(0), Days: 4},
		{ID: 6, Owner: "A", Days: 5},
	}
	load := NewWorkload(tasks, 1)
	slot := load.Slot("A", monday, 2.5)
	if slot.Used != WeeklyLoad(tasks, "A", monday, 1) || slot.Used != 2.5 || slot.Balance != 0 || slot.Capacity != 5 || slot.Start != day(1) || slot.Finish != day(4) {
		t.Errorf("partial days, skip Thu, finish Fri: %+v", slot)
	}
	for _, test := range []struct {
		offset int
		effort float64
		want   int
	}{
		{4, 1.25, 7}, // weekly capacity exists but only Friday is left
		{4, 1, 4},
		{5, .5, 7},
		{0, 3, 7},
		{0, 5, 7},
	} {
		got := load.Slot("A", day(test.offset), test.effort)
		if got.Start != day(test.want) || got.Finish != Finish(day(test.want), test.effort) || got.Balance < 0 {
			t.Errorf("%+v: %+v", test, got)
		}
	}
	if got := load.Slot("A", monday, 5.1); !got.Start.IsZero() {
		t.Fatalf("cross-week charge: %+v", got)
	}
	if got := Finish(day(4), 1.5); got != day(7) {
		t.Fatalf("weekend in prerequisite duration: %s", got)
	}
	if got := Finish(day(6), 5); got != day(11) {
		t.Fatalf("start on Sunday: %s", got)
	}
}

func TestRecommendationSlotSearchBound(t *testing.T) {
	monday := time.Date(2027, 1, 4, 0, 0, 0, 0, time.UTC)
	var all []Task
	for i := 1; i <= 52; i++ {
		all = append(all, Task{ID: i, Owner: "A", Plan: monday.AddDate(0, 0, 7*(i-1)), Days: 5})
	}
	if slot := NewWorkload(all, 0).Slot("A", monday, 1); !slot.Start.IsZero() {
		t.Fatal("unexpected opening", slot)
	}
	if slot := NewWorkload(all, 52).Slot("A", monday, 1); slot.Start != all[51].Plan {
		t.Fatal("lost last opening", slot)
	}
}
