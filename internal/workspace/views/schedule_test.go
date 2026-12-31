package views

import (
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/testdb"
)

func TestScheduleViewsMatrix(t *testing.T) {
	w := New(testdb.Seed(t, store.Records{People: []string{"Lin", "Lee"}, Tasks: []planner.Task{
		{ID: 1, Text: "Prior", Plan: planner.ParseDate("2023-12-29"), Days: 2.5, Owner: "Lin", Done: planner.ParseDate("2024-02-29")},
		{ID: 2, Text: "Current", Plan: planner.ParseDate("2024-01-01"), Days: 1.25, Owner: "Lin"},
		{ID: 3, Plan: planner.ParseDate("2024-01-01"), Days: 3, Owner: "Lin", Container: true},
		{ID: 4, Plan: planner.ParseDate("2024-01-31"), Days: 6, Owner: "Lin"},
	}}))
	m := w.ScheduleMatrix(0, "2024-01-02")
	if len(m.Columns) != 7 || len(m.Rows) != 2 || m.Columns[5].Capacity != 0 || m.Rows[1].Loads[0].Balance != "1" || m.Rows[1].Loads[0].Full {
		t.Fatal(m)
	}
	if l := m.Rows[0].Loads; l[0].Used != "2" || !l[0].Over || l[1].Used != "0.75" || l[1].Balance != "0.25" || len(w.ScheduleCards(l[1].TaskIDs)) != 2 {
		t.Fatal(l)
	}
	if view := w.View(2, 0, "2024-01-02"); view.Count != 1 || view.Days != "1.25" {
		t.Fatal(view)
	}
	month := w.ScheduleMatrix(1, "2024-01-02")
	if len(month.Columns) != 5 || month.Columns[4].Capacity != 3 || month.Rows[0].Loads[0].Used != "1.25" || !month.Rows[0].Loads[4].Over {
		t.Fatal(month)
	}
	year := w.ScheduleMatrix(2, "2024-01-02")
	if len(year.Columns) != 12 || year.Rows[0].Loads[0].Used != "7.25" || year.Rows[0].Loads[1].Used != "0" || year.Columns[1].Capacity != 21 {
		t.Fatal(year)
	}
	for _, tab := range []int{1, 2, 3} {
		blocks := w.ScheduleCalendar(tab, 2, "2024-01-01")
		if len(blocks) != 12 || blocks[0].Index != 1 || blocks[2].Index != 61 {
			t.Fatal("month indexing")
		}
		days, count := 0, 0
		for _, block := range blocks {
			if len(block.Days)%7 != 0 {
				t.Fatal("incomplete week")
			}
			for _, day := range block.Days {
				if day.Number > 0 {
					days++
				}
				count += day.Count
			}
		}
		if days != 366 || tab == 3 && count != 1 || tab != 3 && count != 10 {
			t.Fatalf("tab %d: %d days, %d events", tab, days, count)
		}
	}
	report := w.ScheduleCalendar(3, 1, "2024-02-01")
	if len(report) != 5 || report[0].Days[3].Number != 1 || report[4].Days[3].Date != "2024-02-29" || report[4].Days[3].Count != 1 || report[4].Days[3].Continued {
		t.Fatal(report)
	}
}

func TestCardKeepsSourcePerson(t *testing.T) {
	w := New(testdb.Seed(t, store.Records{Tasks: []planner.Task{{ID: 1, Text: "订单", Owner: "Lin", Source: "记事本", SourcePerson: "苏晓", Created: time.Now()}}}))
	v := w.View(0, 0, "")
	if len(v.Inbox) != 1 || v.Inbox[0].SourcePerson != "苏晓" || v.Inbox[0].Source != "记事本" || v.Inbox[0].Owner != "Lin" {
		t.Fatalf("card lost source person: %+v", v.Inbox)
	}
	if cards := w.ScheduleCards([]int{1}); len(cards) != 1 || cards[0].SourcePerson != "苏晓" {
		t.Fatalf("schedule card lost source person: %+v", cards)
	}
}

func TestInboxDetails(t *testing.T) {
	now := time.Now()
	old := planner.Day(now.AddDate(0, 0, -10))
	w := New(testdb.Seed(t, store.Records{Tasks: []planner.Task{{ID: 1, Container: true}, {ID: 2, ParentID: 1, Created: now, Depends: "3", Plan: old}, {ID: 3, ParentID: 1}, {ID: 4, ParentID: 1, Done: now}}}))
	v := w.View(0, 0, "")
	if len(v.Inbox) != 4 || v.Inbox[0].Completed != 1 || v.Inbox[0].ChildCount != 3 || !v.Inbox[1].Today || v.Inbox[1].Blocked != 3 || !v.Inbox[1].Overdue {
		t.Fatal(v.Inbox)
	}
}
