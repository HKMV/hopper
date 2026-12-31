package planner

import (
	"strings"
	"testing"
	"time"
)

func TestPeriodBoundaries(t *testing.T) {
	dec := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	jan := dec.AddDate(0, 0, 1)
	t1 := Task{ID: 1, Owner: "林川", Text: "优化查询\n保留上下文", Plan: dec, Done: jan, Days: 0.5}
	all := []Task{t1, {ID: 2, Owner: "林川", Plan: jan, Days: 2}, {ID: 3}}
	if len(InPeriod(all, Period{dec, Week}, false)) != 2 || len(InPeriod(all, Period{jan, Month}, false)) != 1 {
		t.Fatal("cross-year planning")
	}
	if len(InPeriod(all, Period{dec, Year}, true)) != 0 || ReportText(InPeriod(all, Period{jan, Year}, true)) != "林川：\n\n1. 优化查询/0.5\n\n" {
		t.Fatal("completion period")
	}
	if (Period{dec, Month}).Step(1) != jan || Monday(jan) != dec.AddDate(0, 0, -3) {
		t.Fatal("month rollover")
	}
	if WeeklyLoad(all, "林川", jan, 1) != 2 {
		t.Fatal("double counted edit")
	}
	if _, err := SaveTask(all, Task{Text: "   "}); err == nil {
		t.Fatal("accepted empty input")
	}
	t1.Text = "更新"
	changed, err := SaveTask(all, t1)
	if err != nil || !strings.HasPrefix(all[0].Text, "优化") || changed[0].Text != "更新" {
		t.Fatal("snapshot mutated")
	}
}

func TestSourcePersonStaysIndependent(t *testing.T) {
	all := []Task{{ID: 1, Text: "原文", Owner: "林川", Source: "记事本"}}
	saved, err := SaveTask(all, Task{ID: 1, Text: "原文", Owner: "林川", Source: "记事本", SourcePerson: "  苏晓  "})
	if err != nil || saved[0].SourcePerson != "苏晓" || saved[0].Source != "记事本" || saved[0].Owner != "林川" {
		t.Fatalf("source person saved as %+v %v", saved, err)
	}
	if all[0].SourcePerson != "" {
		t.Fatal("snapshot mutated")
	}
	blank, err := SaveTask(all, Task{ID: 1, Text: "原文", Owner: "林川", SourcePerson: "   "})
	if err != nil || blank[0].SourcePerson != "" {
		t.Fatalf("blank source person kept: %+v %v", blank, err)
	}
}

func TestUnscheduledCompletion(t *testing.T) {
	now := Day(time.Now())
	p := Period{Anchor: now, Unit: Month}
	tasks := []Task{{Owner: "Alex", Days: 1, Done: now}, {Text: "pending"}}
	if len(BoardTasks(tasks, p)) != 1 || len(InPeriod(tasks, p, false)) != 0 || len(InPeriod(tasks, p, true)) != 1 {
		t.Fatal("unscheduled work must appear on completion without consuming planned capacity")
	}
}
