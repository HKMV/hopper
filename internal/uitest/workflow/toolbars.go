package workflow

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Toolbars(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width == 768 {
		env.OS, env.Idiom, env.Locale = core.OSAndroid, core.IdiomTablet, "en-US"
	}
	if width == 320 {
		env.OS, env.Idiom, env.Dark = core.OSAndroid, core.IdiomPhone, true
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	controls.Wait("new")
	a.Resize(core.Points(width), 780)
	snap := func(page, id string) {
		t.Helper()
		controls.Wait(id)
		a.Settle()
		a.Screenshot(fmt.Sprintf("toolbar-%s-%d", page, width))
	}
	frame := func(id string) core.Bounds { return a.Find("id:" + id).WindowFrame() }
	right := func(b core.Bounds) core.Points { return b.Origin.X + b.Size.Width }
	checkRow := func(ids ...string) {
		t.Helper()
		prev := frame(ids[0])
		for _, id := range ids[1:] {
			next := frame(id)
			if prev.Origin.Y != next.Origin.Y || prev.Size.Height != next.Size.Height || right(prev) > next.Origin.X || right(next) > core.Points(width) {
				t.Fatalf("misaligned controls %v at %s: %+v, %+v", ids, id, prev, next)
			}
			prev = next
		}
	}
	checkCapture := func() {
		t.Helper()
		checkRow("quick-paste", "capture", "quick-save")
		field, save := frame("quick-text"), frame("quick-save")
		if right(field) != right(save) || field.Origin.Y+field.Size.Height >= save.Origin.Y {
			t.Fatalf("input must span the action row: %+v, %+v", field, save)
		}
	}
	snap("pool", "quick-paste")
	checkCapture()
	uitest.SelectSection(a, 1)
	snap("board", "board-view-board")
	checkRow("board-view-board", "board-view-calendar", "board-view-stats", "board-filters")
	if right(frame("board-filters")) != right(frame("timeline")) || a.Exists("id:board-multi") || a.Exists("id:board-detail-toggle") || a.Exists("id:board-rate") {
		t.Fatal("empty board must keep filters at the right edge and omit task actions and progress")
	}
	board := frame("board-view-board")
	uitest.SelectSection(a, 2)
	snap("people", "people-view-overview")
	if width >= 660 {
		checkRow("people-view-overview", "people-view-matrix", "people-view-details", "manage-people")
		if board != frame("people-view-overview") || right(frame("manage-people")) != right(frame("timeline")) {
			t.Fatal("schedule toolbars are not aligned")
		}
	} else {
		checkRow("people-view-overview", "people-view-matrix", "people-view-details")
	}
	uitest.SelectSection(a, 0)
	controls.Wait("quick-text")
	a.Type("id:quick-text", "订单导出")
	controls.PressAndSettle("quick-save")
	controls.Wait("item-1")
	checkRow("quick-paste", "expand-quick")
	controls.PressAndSettle("expand-quick")
	checkCapture()
	checkRow("expand-quick", "quick-paste", "capture", "quick-save")
	if width == 320 {
		snap("expanded", "quick-paste")
		feedback := a.Find("text:已收集需求 #1").WindowFrame()
		if feedback.Origin.Y+feedback.Size.Height > frame("quick-text").Origin.Y {
			t.Fatal("collection feedback covers the next entry")
		}
	}
	controls.PressAndSettle("expand-quick")
	if a.Exists("id:quick-save") {
		t.Fatal("capture did not collapse")
	}
	uitest.SelectSection(a, 1)
	snap("tasks", "item-1")
	if width >= 860 {
		checkRow("board-view-stats", "board-filters", "board-multi", "board-detail-toggle")
		if right(frame("board-detail-toggle")) != right(frame("timeline")) {
			t.Fatal("task actions are not right-aligned")
		}
	}
}
