package planner

import (
	"testing"
	"time"
)

func TestScheduleViewsSpanAndCompletion(t *testing.T) {
	friday := time.Date(2024, 5, 31, 0, 0, 0, 0, time.UTC)
	june := Period{Anchor: friday.AddDate(0, 0, 1), Unit: Month}
	monday := friday.AddDate(0, 0, 3)
	tasks := []Task{
		{ID: 1, Plan: friday, Days: 2.25, Done: monday},
		{ID: 2, Plan: june.Start(), Days: .5},
		{ID: 3, Plan: monday, Days: 8, Container: true},
		{ID: 4, Done: monday, Days: 4},
		{ID: 5, Plan: monday},
	}
	days := ScheduleDays(tasks, june, Planned)
	if len(days) != 30 || len(days[0].Entries) != 1 || days[0].Entries[0].Effort != 0 || !days[0].Entries[0].Continues || len(days[1].Entries) != 0 {
		t.Fatalf("weekend markers: %+v", days[:2])
	}
	if got := days[2].Entries; len(got) != 3 || !got[0].Continued || !got[0].Continues || got[0].Effort != 1 || got[1].Effort != .5 || got[2].Effort != 0 {
		t.Fatalf("carry in: %+v", got)
	}
	if got := days[3].Entries; len(got) != 1 || got[0].Effort != .25 || got[0].Continues || !got[0].Continued {
		t.Fatalf("fraction: %+v", got)
	}
	if got := ScheduleDays(tasks, june, BoardSchedule); len(got[2].Entries) != 4 || len(got[3].Entries) != 1 {
		t.Fatal("board lost an undated completion or projected it forward")
	}
	report := ScheduleDays(tasks, june, CompletedSchedule)
	for i, day := range report {
		if i == 2 {
			if len(day.Entries) != 2 || day.Entries[0].Effort != 2.25 || day.Entries[1].Effort != 4 {
				t.Fatal(day)
			}
		} else if len(day.Entries) != 0 {
			t.Fatalf("report inflated: %+v", day)
		}
	}
	if Effort(InPeriod(tasks, june, false)) != .5 || Effort(InPeriod(tasks, june, true)) != 6.25 {
		t.Fatal("projection changed totals")
	}
}
