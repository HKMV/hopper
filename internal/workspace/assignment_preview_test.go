package workspace

import (
	"testing"

	"github.com/HKMV/hopper/internal/planner"
)

func TestAssignmentPreviewCapacity(t *testing.T) {
	day := parseDate("2030-01-07")
	data := records{People: []string{"林川", "苏晓"}, Tasks: []planner.Task{
		{ID: 1, Owner: "林川", Plan: day, Days: 4},
		{ID: 2, Owner: "林川", Plan: day, Days: 1},
	}}
	change := assignment{TaskIDs: []int{2}, ChangeDays: true, Days: "2"}
	r := previewAssignment(data, change, day)
	if len(r.Weeks) != 1 || len(r.Options) != 2 || data.Tasks[1].Days != 1 {
		t.Fatalf("unexpected preview or mutation: %+v", r)
	}
	week := r.Weeks[0]
	if week.Booked != "4" || week.Added != "2" || week.Balance != "1" || !week.Over || week.Ratio != 1.2 || week.Carry || week.Projected != "6" {
		t.Fatal(week)
	}
	if r.Options[0].Plan != "2030-01-14" || r.Options[0].Owner != "林川" || r.Options[1].Plan != "2030-01-07" || r.Options[1].Owner != "苏晓" {
		t.Fatal(r.Options)
	}
	change.Days = "0.5"
	r = previewAssignment(data, change, day)
	if r.Weeks[0].Over || r.Weeks[0].Balance != "0.5" || len(r.Options) != 0 {
		t.Fatal(r)
	}
	change.Days = "NaN"
	if r = previewAssignment(data, change, day); r.Error != "editor.invalidDays" || len(r.Weeks) != 0 {
		t.Fatal(r)
	}
}

func TestAssignmentPreviewBatchCarry(t *testing.T) {
	monday := parseDate("2030-01-07")
	data := records{People: []string{"Sue", "Lee"}, Tasks: []planner.Task{
		{ID: 1, Owner: "Sue", Plan: monday.AddDate(0, 0, 4), Days: 2.5},
		{ID: 2, Owner: "Lee", Plan: monday.AddDate(0, 0, 5), Days: 1},
		{ID: 3, Owner: "Lee", Plan: monday.AddDate(0, 0, 7), Days: 3},
		{ID: 4, Owner: "Lee", Plan: monday, Days: 0},
		{ID: 5, Owner: "Lee", Days: 0.5},
	}}
	change := assignment{TaskIDs: []int{1, 2, 4, 5}, ChangeOwner: true, Owner: "Lee"}
	r := previewAssignment(data, change, monday)
	if len(r.Weeks) != 2 || r.Total != "4" || r.Unscheduled != 1 || r.Unestimated != 1 || r.Reassigned != 1 || len(r.Options) != 0 {
		t.Fatal(r)
	}
	if row := r.Weeks[0]; row.Added != "3.5" || row.Booked != "0" || row.Projected != "1" || !row.Carry || row.ProjectedOver || row.Over {
		t.Fatal(row)
	}
	if row := r.Weeks[1]; row.Added != "0" || row.Booked != "3" || row.Projected != "5.5" || !row.ProjectedOver || row.ProjectedBalance != "0.5" || row.Over {
		t.Fatal(row)
	}
	next, _ := applyAssignment(data, change)
	for i, row := range r.Weeks {
		week := planner.Period{Anchor: monday.AddDate(0, 0, 7*i)}
		days := planner.ScheduleDays(next.Tasks, week, planner.Planned)
		var occupied float64
		for _, day := range days {
			for _, entry := range day.Entries {
				occupied += entry.Effort
			}
		}
		if displayLoad(occupied) != row.Projected {
			t.Fatal(occupied, row)
		}
	}
}

func TestAssignmentPreviewBatchRecommendation(t *testing.T) {
	monday := parseDate("2030-01-07")
	data := records{People: []string{"Sue", "Lee"}, Tasks: []planner.Task{
		{ID: 1, Owner: "Sue", Plan: monday, Days: 2.5},
		{ID: 2, Owner: "Lee", Plan: monday, Days: 1},
		{ID: 3, Owner: "Lee", Plan: monday, Days: 3},
	}}
	change := assignment{TaskIDs: []int{1, 2}, ChangeOwner: true, Owner: "Lee"}
	r := previewAssignment(data, change, monday)
	if len(r.Options) != 2 || r.Options[0].Balance != "1.5" || r.Options[1].Balance != "1.5" || r.Weeks[0].Balance != "1.5" || !r.Weeks[0].Over {
		t.Fatal(r)
	}
	data.Tasks[1].Depends = "1"
	if r = previewAssignment(data, change, monday); len(r.Options) != 0 {
		t.Fatal("Cannot schedule a dependency at the same time", r)
	}
}
