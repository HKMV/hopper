package board

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func boardFixture(t *testing.T, root uitest.View, width core.Points) (*nsgotest.App, func(string)) {
	t.Helper()
	now := planner.Day(time.Now())
	tasks := []planner.Task{
		{ID: 1, Text: "订单导出\n完整原文", Project: "销售", Module: "订单", Days: 2, Created: now},
		{ID: 2, Text: "导出通知", Depends: "1", Project: "销售", Module: "订单", Owner: "林川", Plan: now, Created: now},
		{ID: 3, Text: "采购入库", Project: "采购", Module: "库存", Created: now},
	}
	for i := 4; i <= 14; i++ {
		tasks = append(tasks, planner.Task{ID: i, Text: "其他任务", Created: now})
	}
	raw, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{"Tasks": tasks, "People": []string{"林川"}}})
	if err != nil {
		t.Fatal(err)
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	if width > 1100 {
		env = core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	}
	a := nsgotest.Start(t, root, nsgotest.Size(width, 800), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(raw)}))
	press := uitest.ByID(t, a, 3*time.Second).PressAndSettle
	a.WaitFor("id:quick-text", 3*time.Second)
	a.Resize(width, 800)
	press("nav-1")
	return a, press
}

func InspectAndMove(t *testing.T, root uitest.View) {
	a, press := boardFixture(t, root, 1480)
	press("board-issues")
	a.WaitFor("id:item-2", time.Second)
	if a.Exists("id:item-1") {
		t.Fatal("unblocked prerequisite shown as blocked")
	}
	press("board-filter-clear")
	press("board-detail-toggle")
	press("item-1")
	a.WaitFor("id:board-detail >> text:订单导出\n完整原文", time.Second)
	if a.Exists("id:editor-dialog") {
		t.Fatal("card opened an editor in inspection mode")
	}
	a.Screenshot("board-details")
	press("item-2")
	a.WaitFor("id:board-detail >> text:导出通知", time.Second)
	press("board-detail-toggle")
	press("board-multi")
	press("item-2")
	press("board-move")
	press("board-batch-stage-2")
	press("board-batch-save")
	a.WaitFor("id:board-batch-error", 3*time.Second)
	press("board-batch-cancel")
	press("item-1")
	press("board-move")
	press("board-batch-stage-2")
	a.WaitFor("id:board-batch-owner", time.Second)
	if a.Enabled("id:board-batch-save") {
		t.Fatal("completion missing an owner")
	}
	a.Type("id:board-batch-owner", "Bea")
	a.Settle()
	a.Screenshot("board-batch")
	press("board-batch-save")
	a.WaitFor("id:board-column-2 >> id:item-1 >> text:Bea", 3*time.Second)
	a.WaitFor("id:board-column-2 >> id:item-2 >> text:林川", time.Second)
}

func FiltersAndDay(t *testing.T, root uitest.View) {
	a, press := boardFixture(t, root, 320)
	if nsgotest.Target() == "" {
		pos := func() core.Points {
			return a.Find("id:item-1").WindowFrame().Origin.Y - a.Find("id:board-list-0").WindowFrame().Origin.Y
		}
		y0 := pos()
		a.Scroll("id:board-list-0", 180)
		a.Settle()
		after := pos()
		if after >= y0-50 {
			t.Fatalf("lane didn't scroll %v -> %v", y0, after)
		}
		press("lane-1")
		press("lane-0")
		if delta := pos() - after; delta > 2 || delta < -2 {
			t.Fatalf("scroll changed after returning %v", delta)
		}
	}
	press("board-filters")
	press("board-filter-project")
	press("board-filter-project-销售")
	press("board-filter-module")
	if a.Exists("id:board-filter-module-库存") {
		t.Fatal("module from another project")
	}
	press("board-filter-module-订单")
	press("board-filter-owner")
	a.ScrollIntoView("id:board-filter-owner-林川")
	press("board-filter-owner-林川")
	press("board-filter-apply")
	a.WaitFor("id:item-2", time.Second)
	if a.Exists("id:item-1") || a.Exists("id:item-3") {
		t.Fatal("filter mismatch")
	}
	press("board-filter-clear")
	press("board-view-calendar")
	press("span-1")
	now := time.Now()
	first := fmt.Sprintf("id:period-%d", time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.Local).YearDay())
	a.WaitFor(first, time.Second)
	week := a.Find(first).WindowFrame()
	if week.Origin.X+week.Size.Width > 320 {
		t.Fatalf("week drill-down clipped: %v", week)
	}
	press("calendar-day-1")
	a.WaitFor("id:calendar-detail", time.Second)
	press("board-view-board")
	a.WaitFor("id:board-column-0", time.Second)
	press("board-view-calendar")
	a.WaitFor("id:calendar-detail", time.Second)
	a.ScrollIntoView("id:calendar-assign")
	press("calendar-assign")
	press("pool-handoff-cancel")
	a.WaitFor("id:calendar-detail", 3*time.Second)
	a.ScrollIntoView("id:calendar-assign")
	press("calendar-assign")
	press("pool-handoff-new")
	a.WaitFor("id:text", time.Second)
	a.Type("id:text", "从月历新建")
	a.Type("id:owner", "林川")
	press("save")
	a.WaitFor("id:calendar-detail", 3*time.Second)
	a.Screenshot("calendar-return-320")
	press("span-0")
	press("agenda-day-2")
	a.ScrollIntoView("id:agenda-assign")
	press("agenda-assign")
	press("pool-handoff-cancel")
	a.WaitFor("id:agenda-detail", 3*time.Second)
}

// Verify that changing the time range never pushes the working board below
// a full calendar. Check navigation from a summary back to its actual tasks.
func DisplayModes(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 640), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.ScrollAndPressAndSettle
	wait("quick-text")
	a.Resize(320, 640)
	a.Type("id:quick-text", "导出上月数据")
	wait("quick-save")
	a.Press("id:quick-save")
	wait("item-1")
	uitest.SelectSection(a, 1)
	wait("board-view-board")
	wait("board-stage-0")
	a.WaitFor("text:本期暂无排期", time.Second)
	if a.Exists("text:任务看板") || a.Exists("text:0 项 · 0 人天") || a.Exists("id:board-planned-days") {
		t.Fatal("mobile board repeats the heading or shows empty scheduled effort")
	}
	for _, id := range []string{"span-0", "span-1", "span-2", "today", "next", "previous", "lane-0", "lane-1", "lane-2", "board-view-stats", "board-more-1"} {
		frame := a.Find("id:" + id).WindowFrame()
		if frame.Size.Width < 44 || frame.Size.Height < 44 || frame.Origin.X < 0 || frame.Origin.X+frame.Size.Width > 320 {
			t.Fatalf("%s outside touch bounds %+v", id, frame)
		}
	}
	for _, span := range []string{"span-1", "span-2"} {
		press(span)
		wait("item-1")
		box := a.Find("id:item-1").WindowFrame()
		t.Log(span, "first card", box)
		if a.Exists("id:heat-1") || a.Exists("id:calendar-day-1") || box.Origin.Y >= 445 {
			t.Fatalf("%s: task needs unnecessary scrolling", span)
		}
	}
	a.Screenshot("board-annual-tasks")
	press("board-view-calendar")
	wait("heat-1")
	press("period-1")
	wait("calendar-day-1")
	press("period-1")
	wait("agenda-day-6")
	press("agenda-day-0")
	wait("agenda-assign")
	press("board-view-stats")
	wait("board-stats")
	press("board-alert-unscheduled")
	wait("board-review-1")
	press("board-stat-0")
	wait("item-1")
	press("board-view-stats")
	uitest.SelectSection(a, 0)
	wait("quick-text")
	uitest.SelectSection(a, 1)
	wait("board-stats")
}
