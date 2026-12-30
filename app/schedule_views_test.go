package main

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestScheduleViews(t *testing.T)      { scheduleViews(t, 1180) }
func TestScheduleViewsPhone(t *testing.T) { scheduleViews(t, 320) }

func scheduleViews(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	phone := width < 820
	if phone {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomPhone
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	click := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	wait("new")
	a.Resize(core.Points(width), 780)
	if phone {
		click("settings")
		click("settings-appearance")
		click("lang-en")
		click("theme-indigo")
		click("mode-dark")
		click("settings-back")
		click("close-settings")
	}
	click("new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "跨日交付")
	a.Type("id:owner", "林川")
	a.Type("id:days", "1.5")
	click("this-week")
	click("save")
	wait("item-1")
	selectSection(a, 2)
	click = func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	click("people-view-matrix")
	if phone {
		a.WaitFor("id:matrix-grid >> text:Schedule matrix", time.Second)
	} else {
		a.WaitFor("id:matrix-grid >> text:排期矩阵", time.Second)
	}
	click("matrix-0-0")
	wait("matrix-item-1")
	click("matrix-0-1")
	wait("matrix-item-1")
	wait("matrix-assign")
	if phone && nsgotest.Target() == "" {
		a.Resize(720, 780)
		a.Settle()
		wait("matrix-0-6")
		wait("matrix-item-1")
		a.Resize(320, 780)
		a.Settle()
		wait("matrix-item-1")
	}
	a.Screenshot(fmt.Sprintf("schedule-week-%d", width))
	if phone && a.Find("id:matrix-close").WindowFrame().Size.Height < 43 {
		t.Fatal("collapse button too small")
	}
	click("matrix-close")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:matrix-detail") })
	click("matrix-0-1")
	wait("matrix-item-1")
	if phone {
		click("matrix-next")
		a.WaitUntil(time.Second, func() bool { return !a.Exists("id:matrix-detail") && !a.Exists("id:matrix-0-0") })
		click("matrix-prev")
		wait("matrix-0-0")
		if nsgotest.Target() == "" {
			a.Pan("id:matrix-grid", core.Point{X: -96})
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:matrix-0-0") })
			a.Pan("id:matrix-grid", core.Point{X: 96})
			wait("matrix-0-0")
		}
	} else {
		wait("matrix-0-6")
	}
	now := time.Now()
	monday := planner.Monday(now)
	click("span-1")
	if now.Month() != monday.Month() {
		// The task starts on Monday, which can be in the preceding month.
		click("previous")
	}
	wait("calendar-day-1")
	for n := 1; n <= 28; n++ {
		rect := a.Find(fmt.Sprintf("id:calendar-day-%d", n)).Bounds()
		if n == 1 {
			t.Logf("%d calendar cell: %v", width, rect.Size)
		}
		if rect.Size.Width < 32 || rect.Size.Height < 44 {
			t.Fatalf("day %d hit area: %+v", n, rect)
		}
	}
	click(fmt.Sprintf("calendar-day-%d", monday.Day()))
	wait("calendar-item-1")
	a.Screenshot(fmt.Sprintf("schedule-month-%d", width))
	click("calendar-drill")
	wait("matrix-0-0")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:calendar-day-1") })
	click("span-2")
	wait("period-1")
	wait("heat-1")
	heat := a.Find("id:heat-1").Children
	if len(heat) != 35 && len(heat) != 42 {
		t.Fatalf("January heatmap: %d slots", len(heat))
	}
	first, seventh, eighth := heat[0].Bounds(), heat[6].Bounds(), heat[7].Bounds()
	if first.Origin.Y != seventh.Origin.Y || first.Origin.X != eighth.Origin.X || first.Origin.Y >= eighth.Origin.Y || seventh.Origin.X <= first.Origin.X {
		t.Fatalf("heatmap rows: %v %v %v", first, seventh, eighth)
	}
	t.Logf("%d heatmap cells: %v %v %v", width, first, seventh, eighth)
	a.Screenshot(fmt.Sprintf("schedule-heat-%d", width))
	click("matrix-0-0")
	click("matrix-drill")
	wait("calendar-day-1")
	click("period-1")
	wait("matrix-0-0")
	click("today")
	click("matrix-0-0")
	click("matrix-item-1")
	wait("editor-dialog")
}

// Exercise the same import path as a populated workspace, without relying on
// the user's files. Check that the matrix and heatmap distinguish occupancy.
func TestTeamCapacity(t *testing.T) {
	now := time.Now()
	monday := planner.Monday(now)
	names := []string{"林川", "周宁", "苏予", "顾晨", "许然"}
	titles := []string{"订单导出", "批次筛选", "库存同步", "收货校验", "扫码追溯"}
	var tasks []planner.Task
	add := func(day time.Time, who int, days float64) {
		tasks = append(tasks, planner.Task{ID: len(tasks) + 1, Text: titles[who], Owner: names[who], Plan: day, Days: days, Created: day, Project: "仓储"})
	}
	add(monday, 0, 2.5)
	add(monday, 0, 0.5)
	add(monday, 1, 0.5)
	add(monday.AddDate(0, 0, 1), 1, 2)
	add(monday.AddDate(0, 0, 2), 2, 2.5)
	add(monday.AddDate(0, 0, 3), 3, 2)
	for month := time.January; month <= time.December; month++ {
		for i := 0; i < 6; i++ {
			date := time.Date(monday.Year(), month, 2+i*4, 0, 0, 0, 0, time.UTC)
			if date.Before(monday.AddDate(0, 0, -6)) || !date.Before(monday.AddDate(0, 0, 7)) {
				add(date, i%len(names), float64((int(month)+i)%3+1))
			}
		}
	}
	raw, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{"Tasks": tasks, "People": names, "Projects": []string{"仓储"}}})
	if err != nil {
		t.Fatal(err)
	}
	a := nsgotest.Start(t, App, nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}), nsgotest.Size(1180, 780), nsgotest.Storage(map[string]string{"hopper.tasks": string(raw)}))
	a.WaitFor("id:new", 4*time.Second)
	a.Resize(1180, 780)
	selectSection(a, 2)
	a.WaitFor("id:team-capacity", 2*time.Second)
	a.WaitFor("id:next-load-林川", time.Second)
	a.WaitFor("id:person-assign-0", time.Second)
	a.Press("id:person-detail-0")
	a.WaitFor("id:people-show-all", time.Second)
	a.Press("id:people-show-all")
	a.WaitFor("id:item-1", time.Second)
	a.Press("id:people-view-matrix")
	for cell, label := range map[string]string{"4-0": "空闲", "1-0": "有余量", "0-1": "已满", "0-0": "超载", "0-5": "休息"} {
		a.WaitFor("id:matrix-"+cell+" >> text:"+label, 2*time.Second)
	}
	a.Settle()
	a.Screenshot("team-capacity")
	a.Press("id:span-1")
	a.WaitFor("id:calendar-day-1", 2*time.Second)
	a.Settle()
	a.Screenshot("team-calendar")
	a.Press("id:span-2")
	for m := time.January; m <= time.December; m++ {
		start := time.Date(monday.Year(), m, 1, 0, 0, 0, 0, time.UTC)
		a.WaitFor(fmt.Sprintf("id:heat-%d", start.YearDay()), 2*time.Second)
	}
	a.Settle()
	a.Screenshot("team-heatmap")
}

// A matrix cell supplies an owner and exact date. Applying the handoff must
// move the selected task into that cell, without re-entering either field.
func TestMatrixAssignment(t *testing.T) {
	raw, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{
		"Tasks":  []planner.Task{{ID: 1, Text: "清点库存", Days: 1, Created: planner.Day(time.Now())}},
		"People": []string{"林川"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 780), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(raw)}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	wait("item-1")
	a.Resize(320, 780)
	selectSection(a, 2)
	press("people-view-matrix")
	press("matrix-0-1")
	wait("matrix-assign")
	a.ScrollIntoView("id:matrix-assign")
	press("matrix-assign")
	wait("pool-handoff-cancel")
	a.ScrollIntoView("id:item-1")
	press("item-1")
	wait("direct-owner")
	press("direct-apply")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:direct-apply") && !a.Exists("id:pool-handoff-cancel") })
	// Saving returns directly to the original cell without another tap.
	wait("matrix-detail")
	wait("matrix-item-1")
	a.WaitFor("id:matrix-item-1 >> text:林川", time.Second)
}
