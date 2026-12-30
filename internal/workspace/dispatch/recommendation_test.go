package dispatch

import (
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

func TestRecommendHistoryAndCapacity(t *testing.T) {
	monday := time.Date(2027, 1, 4, 10, 0, 0, 0, time.Local)
	yesterday := planner.Day(monday).AddDate(0, 0, -1)
	data := store.Records{People: []string{"A", "B", "C", "D"}, Tasks: []planner.Task{
		{ID: 1, Text: "明细批次筛选", Owner: "B", Days: 1, Done: yesterday},
		{ID: 2, Headline: "明细批次筛选", Text: "原文", Owner: "B", Days: 2, Done: yesterday},
		{ID: 3, Text: "明细批次筛选", Owner: "A", Days: 35, Done: yesterday},
		{ID: 4, Text: "明细批次筛选", Owner: "B", Days: 5},
		{ID: 5, Text: "明细批次筛选", Owner: "B", Days: 5, Done: yesterday, Container: true},
		{ID: 6, Text: "明细批次筛选", Owner: "B", Days: 5, Done: monday.AddDate(0, 0, 3)},
		{ID: 7, Text: "隔离无关工作", Owner: "A", Days: 5, Plan: planner.Day(monday)},
		{ID: 8, Text: "明细批次筛选", Owner: "C", Days: 4, Plan: planner.Day(monday)},
	}}
	original := slices.Clone(data.Tasks)
	d := Input{ID: 8, Text: "明细批次筛选"}
	r := Recommend(data, d, monday)
	if r.Error != "" || r.Basis != "history" || r.Days != "2" || len(r.History) != 3 || r.History[0].ID != 3 || r.History[1].Title != "明细批次筛选" || r.History[2].Done != "2027-01-03" {
		t.Fatal(r)
	}
	if len(r.Options) != 3 || r.Options[0].Owner != "B" || r.Options[0].Matches != 2 || r.Options[0].Reason != "familiar" || r.Options[0].Finish != "2027-01-05" || r.Options[1].Owner != "C" || r.Options[1].Used != "0" || r.Options[1].Balance != "3" {
		t.Fatal(r.Options)
	}
	d.Owner = " A "
	d.Days = "0.5"
	r = Recommend(data, d, monday)
	if r.Basis != "manual" || r.Days != "0.5" || r.Options[0].Reason != "preferred" || r.Options[0].Owner != "A" || r.Options[0].Plan != "2027-01-11" || r.Options[1].Plan != "2027-01-04" {
		t.Fatal(r)
	}
	if !reflect.DeepEqual(data.Tasks, original) || d.Owner != " A " || d.Plan != "" || len(data.People) != 4 {
		t.Fatal("preview changed saved tasks, directory or draft")
	}
	d = Input{Text: "写入支付令牌", Plan: "2027-01-16", Owner: "新人"}
	r = Recommend(store.Records{}, d, monday)
	if r.Basis != "default" || r.Days != "1" || len(r.Options) != 1 || r.Options[0].Owner != "新人" || r.Options[0].Plan != "2027-01-18" {
		t.Fatal(r)
	}
}

func TestRecommendDependencyBoundary(t *testing.T) {
	monday := planner.ParseDate("2027-01-04")
	data := store.Records{People: []string{"B"}, Tasks: []planner.Task{
		{ID: 1, Text: "前置", Owner: "A", Days: 1.5, Plan: planner.ParseDate("2027-01-08")},
		{ID: 2, Text: "执行", Depends: "1,3"},
		{ID: 3, Text: "录入", Owner: "B", Done: monday},
	}}
	d := Input{ID: 2}
	r := Recommend(data, d, monday)
	if r.Earliest != "2027-01-12" || len(r.Options) != 1 || r.Options[0].Plan != r.Earliest {
		t.Fatal(r)
	}
	d.Plan = "2027-02-03"
	if got := Recommend(data, d, monday); got.Earliest != d.Plan {
		t.Fatal(got)
	}
	for _, p := range []planner.Task{
		{ID: 1, Owner: "A", Days: 1},
		{ID: 1, Plan: monday, Days: 1},
		{ID: 1, Owner: "A", Plan: monday},
		{ID: 1, Owner: "A", Plan: monday.AddDate(0, 0, -7), Days: 1},
	} {
		data.Tasks[0] = p
		if got := Recommend(data, d, monday); got.Error != "blocked" || got.Blocked != 1 || len(got.Options) > 0 {
			t.Fatal(p, got)
		}
	}
	data.Tasks[0].Done = monday
	if got := Recommend(data, d, monday); got.Error != "" || got.Earliest != d.Plan {
		t.Fatal(got)
	}
}

func TestRecommendValidation(t *testing.T) {
	for _, tc := range []struct {
		d    Input
		want string
	}{
		{Input{Container: true}, "container"}, {Input{Finished: true}, "finished"}, {Input{Plan: "2027-02-29"}, "invalidDate"},
		{Input{Days: "NaN"}, "invalidDays"}, {Input{Days: "-1"}, "invalidDays"}, {Input{Days: "abc"}, "invalidDays"}, {Input{Days: "+Inf"}, "invalidDays"},
		{Input{Days: "5.2"}, "tooLarge"}, {Input{}, "noPeople"},
	} {
		if got := Recommend(store.Records{}, tc.d, planner.ParseDate("2027-01-04")); got.Error != tc.want || len(got.Options) != 0 {
			t.Errorf("%+v: expected %s, got %+v", tc.d, tc.want, got)
		}
	}
}

func TestRecommendationChainedRelease(t *testing.T) {
	monday := planner.ParseDate("2027-01-04")
	data := store.Records{People: []string{"A"}, Tasks: []planner.Task{
		{ID: 1, Owner: "A", Plan: planner.ParseDate("2027-01-08"), Days: 1},
		{ID: 2, Owner: "B", Plan: monday, Days: 2, Depends: "1"},
		{ID: 3, Depends: "2,1"},
	}}
	task := Input{ID: 3}
	if r := Recommend(data, task, monday); r.Earliest != "2027-01-13" || r.Error != "" {
		t.Fatal(r)
	}
	data.Tasks[0].Depends = "3"
	if r := Recommend(data, task, monday); r.Error != "blocked" || len(r.Options) != 0 {
		t.Fatal(r)
	}
	data.Tasks[0].Depends = "42"
	if r := Recommend(data, task, monday); r.Blocked != 42 || len(r.Options) != 0 {
		t.Fatal(r)
	}
}

func TestRecommendEvidenceScopeAndLimit(t *testing.T) {
	today := planner.ParseDate("2027-01-04")
	data := store.Records{People: []string{"A"}}
	for n := 1; n <= 7; n++ {
		data.Tasks = append(data.Tasks, planner.Task{ID: n, Text: "项目样本", Project: "WMS", Module: "库存", Owner: "A", Days: float64(n), Done: today.AddDate(0, 0, -8+n)})
	}
	task := Input{Text: "订单发运", Project: "WMS", Module: "库存"}
	got := Recommend(data, task, today)
	if len(got.History) != 5 || got.History[0].ID != 7 || got.History[4].ID != 3 || got.Days != "5" || got.Basis != "history" {
		t.Fatal(got)
	}
	task.Project = "another"
	if got := Recommend(data, task, today); len(got.History) != 0 || got.Basis != "default" {
		t.Fatal(got)
	}
	task.Project = "WMS"
	task.Module = "采购"
	if got := Recommend(data, task, today); len(got.History) != 0 || got.Basis != "default" {
		t.Fatal(got)
	}
}
