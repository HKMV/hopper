package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestBoardActions(t *testing.T)      { boardActions(t, 1180) }
func TestBoardActionsPhone(t *testing.T) { boardActions(t, 320) }

func boardActions(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	phone := width < 820
	if phone {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomPhone
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	click := func(id string) {
		t.Helper()
		wait(id)
		a.Press("id:" + id)
		// Sheet children are mounted before the native entrance transition ends.
		if phone && id == "board-more-1" {
			wait("board-actions-body")
			a.Advance(500 * time.Millisecond)
			a.Settle()
		}
	}
	press := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	closed := func() {
		t.Helper()
		a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:board-actions") })
		wait("item-1")
	}
	wait("new")
	a.Resize(core.Points(width), 780)
	click("new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "复核订单导出列")
	a.Type("id:owner", "林川")
	a.Type("id:days", "1.5")
	press("this-week")
	click("save")
	wait("item-1")
	wait("board-track")
	if phone {
		wait("board-stage-1")
		a.WaitFor("text:预计 1.5 人天", time.Second)
		progress := a.Find("id:board-rate").WindowFrame()
		effort := a.Find("id:board-planned-days").WindowFrame()
		if progress.Origin.Y != effort.Origin.Y || progress.Origin.X+progress.Size.Width > effort.Origin.X || effort.Origin.X+effort.Size.Width > 320 {
			t.Fatalf("planned summary outside one row: %v %v", progress, effort)
		}
	}
	if a.Exists("id:board-progress") && a.Find("id:board-progress").Bounds().Size.Width > 0 {
		t.Fatal("one active task must not fill completion bar")
	}
	click("board-more-1")
	wait("board-owner")
	a.Screenshot(fmt.Sprintf("board-quick-%d", width))
	if phone {
		for _, id := range []string{"board-clear-owner", "board-this", "board-next", "board-clear-date", "board-toggle"} {
			if r := a.Find("id:" + id).WindowFrame(); r.Size.Height < 44 || r.Size.Width < 44 {
				t.Fatalf("%s undersized: %v", id, r)
			}
		}
		if a.Exists("id:board-actions-close") {
			t.Fatal("redundant mobile board close")
		}
	} else {
		click("board-actions-close")
		closed()
		click("board-more-1")
		wait("board-owner")
	}
	press("board-clear-date")
	a.WaitFor("id:board-date >> text:暂不排期", 2*time.Second)
	click("board-save")
	closed()
	wait("board-backlog-1")
	if phone && (a.Exists("id:board-planned-days") || a.Exists("text:0 项 · 0 人天")) {
		t.Fatal("an unscheduled task produced a planned effort summary")
	}
	if a.Exists("id:board-track") {
		t.Fatal("unscheduled task included in period progress")
	}
	// An undated completion belongs to this period by its completion date,
	// without creating planned effort or inflating the completion ratio.
	click("board-more-1")
	press("board-toggle")
	closed()
	wait("board-backlog-2")
	wait("board-date-1")
	if a.Exists("id:board-track") {
		t.Fatal("an undated completion changed the scheduled completion ratio")
	}
	click("next")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:item-1") })
	click("today")
	wait("board-date-1")
	if phone {
		click("lane-0")
		a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:item-1") })
		click("lane-2")
		wait("board-backlog-2")
	}
	click("board-more-1")
	press("board-toggle")
	closed()
	wait("board-backlog-1")
	click("board-more-1")
	press("board-clear-owner")
	a.Type("id:board-owner", "陈明")
	click("board-save")
	closed()
	a.WaitFor("id:item-1 >> text:陈明", 3*time.Second)
	click("board-more-1")
	press("board-pick-林川")
	press("board-this")
	click("board-save")
	closed()
	wait("board-track")
	if !phone {
		a.DragTo("id:item-1", "id:board-stage-0")
		wait("board-actions")
		click("board-cancel")
		closed()
		if !a.Exists("id:board-column-1 >> id:item-1") {
			t.Fatal("cancelled move changed lane")
		}
		a.DragTo("id:item-1", "id:board-stage-0")
		click("board-save")
		closed()
		a.WaitFor("id:board-column-0 >> id:item-1", time.Second)
		a.DragTo("id:item-1", "id:board-stage-1")
		click("board-save")
		wait("board-error")
		a.Type("id:board-owner", "林川")
		click("board-save")
		closed()
		a.WaitFor("id:board-column-1 >> id:item-1", time.Second)
		a.DragTo("id:item-1", "id:board-stage-2")
		click("board-save")
		closed()
		a.WaitFor("id:board-column-2 >> id:item-1", time.Second)
		a.DragTo("id:item-1", "id:board-stage-1")
		click("board-save")
		closed()
		a.WaitFor("id:board-column-1 >> id:item-1", time.Second)
	}
	click("board-more-1")
	press("board-toggle")
	closed()
	if a.Find("id:board-progress").Bounds().Size.Width < 200 {
		t.Fatal("completed task not reflected on board")
	}
	click("board-more-1")
	press("board-toggle")
	closed()
	if a.Exists("id:board-progress") && a.Find("id:board-progress").Bounds().Size.Width > 0 {
		t.Fatal("reopening did not reset progress")
	}
	a.Screenshot(fmt.Sprintf("board-reopened-%d", width))
	if !phone {
		a.Resize(820, 780)
		a.Advance(500 * time.Millisecond)
		a.WaitUntil(3*time.Second, func() bool { return a.Find("id:item-1").Bounds().Size.Width >= 200 })
		wait("board-column-0")
		wait("board-column-2")
		a.Screenshot("board-820-collapsed")
		a.Key("mod+b")
		a.Advance(500 * time.Millisecond)
		wait("lane-1")
		wait("item-1")
		if a.Exists("id:board-column-0") || a.Exists("id:board-column-2") {
			t.Fatal("expanded sidebar left the narrow board in three-column mode")
		}
		a.Screenshot("board-820-expanded")
		a.Key("mod+b")
		a.Advance(500 * time.Millisecond)
		wait("board-column-0")
		wait("board-column-2")
	}
	click("item-1")
	wait("editor-dialog")
}

// Verify that the board's quick action and drag routes keep the same dependency
// rules as the full editor. A failed move must leave the persisted card intact.
func TestBoardActionsDependencies(t *testing.T) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	closePanel := func() { t.Helper(); a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:board-actions") }) }
	wait("new")
	a.Resize(1180, 780)
	a.Press("id:new")
	wait("text")
	a.Press("id:text")
	a.Type("id:text", "生成出库记录；核对出库编码")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:paste") })
	press("open-split")
	press("split-local")
	press("split-need-T2")
	wait("split-linked-T2")
	wait("split-ready")
	a.Press("id:split-save")
	wait("item-1")
	selectSection(a, 1)
	wait("board-stage-2")
	wait("item-2")
	wait("item-3")
	dependent, first := "2", "3"
	if a.Exists("id:board-blocked-3") {
		dependent, first = first, dependent
	}
	wait("board-blocked-" + dependent)
	// Dropping an unassigned task into Done requires a name and validation.
	a.DragTo("id:item-"+dependent, "id:board-stage-2")
	wait("board-owner")
	a.Type("id:board-owner", "林川")
	a.Press("id:board-save")
	wait("board-error")
	a.Press("id:board-cancel")
	closePanel()
	a.WaitFor("id:board-column-0 >> id:item-"+dependent, time.Second)
	if a.Exists("id:item-" + dependent + " >> text:林川") {
		t.Fatal("failed completion changed assignee")
	}
	for _, id := range []string{first, dependent} {
		press("board-more-" + id)
		wait("board-owner")
		a.Type("id:board-owner", "林川")
		press("board-toggle")
		closePanel()
		a.WaitFor("id:board-column-2 >> id:item-"+id, time.Second)
		if a.Exists("id:board-blocked-" + dependent) {
			t.Fatal("completing the prerequisite did not clear the warning")
		}
	}
	press("board-more-" + first)
	press("board-toggle")
	wait("board-error")
	a.Press("id:board-cancel")
	closePanel()
	a.WaitFor("id:board-column-2 >> id:item-"+first, time.Second)
}

// Verify that changing the time range never pushes the working board below
// a full calendar. Check navigation from a summary back to its actual tasks.
func TestDisplayModes(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 640), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id); a.Settle() }
	wait("quick-text")
	a.Resize(320, 640)
	a.Type("id:quick-text", "导出上月数据")
	wait("quick-save")
	a.Press("id:quick-save")
	wait("item-1")
	selectSection(a, 1)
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
	selectSection(a, 0)
	wait("quick-text")
	selectSection(a, 1)
	wait("board-stats")
}
