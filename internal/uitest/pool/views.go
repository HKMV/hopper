package pool

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func ContinuityPhone(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 640), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.PressAndSettle
	wait("quick-text")
	a.Resize(320, 640)
	for i, text := range []string{"订单查询", "退货统计"} {
		a.Type("id:quick-text", text)
		press("quick-save")
		wait(fmt.Sprintf("item-%d", i+1))
	}
	press("pool-multi")
	press("pool-all")
	a.Type("id:pool-search", "订单")
	a.WaitFor("text:已选 2 项，当前可见 1 项", time.Second)
	press("pool-all")
	press("clear-search")
	a.WaitFor("text:已选 2 项，当前可见 2 项", time.Second)
	press("pool-filters")
	press("pool-scope")
	press("pool-scope-today")
	press("filters-results")
	a.WaitFor("text:批量分派 (2)", time.Second)
	press("pool-multi")
	a.Type("id:pool-search", "订单")
	a.Type("id:quick-text", "新发票")
	if nsgotest.Target() == "" {
		for _, h := range []core.Points{290, 320, 350} {
			env.KeyboardHeight = h
			a.SetEnvironment(env)
			a.Settle()
			for _, id := range []string{"quick-text", "quick-save"} {
				b := a.Find("id:" + id).WindowFrame()
				t.Logf("keyboard top %.0f, %s %+v", 640-h, id, b)
				if b.Origin.Y < 24 || b.Size.Height < 32 || b.Origin.Y+b.Size.Height > 641-h || a.Exists("id:pool-search") {
					t.Fatalf("keyboard overlaps %s at %.0f", id, h)
				}
			}
		}
		env.KeyboardHeight = 0
		a.SetEnvironment(env)
		a.Settle()
	}
	press("quick-save")
	a.WaitFor("text:已收集需求 #3", 3*time.Second)
	uitest.SelectSection(a, 1)
	uitest.SelectSection(a, 0)
	wait("clear-search")
	wait("clear-filters")
	wait("item-1")
	if a.Exists("id:item-2") || a.Exists("id:item-3") {
		t.Fatal("search was reset during capture or navigation")
	}
	press("clear-search")
	wait("item-3")
	wait("item-2")
	reset := a.Find("id:clear-filters").WindowFrame()
	projects := a.Find("id:manage-projects").WindowFrame()
	if reset.Size.Height < 43 || reset.Origin.Y != projects.Origin.Y || reset.Origin.X+reset.Size.Width > projects.Origin.X {
		t.Fatalf("filter reset must share the heading row with projects: %+v, %+v", reset, projects)
	}
	a.Screenshot("continuity-phone")
	press("clear-filters")
	a.WaitFor("text:待分派  3", 2*time.Second)
	if a.Exists("id:clear-filters") {
		t.Fatal("reset did not clear the active view")
	}
}

func SavedViewAndScroll(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 720), nsgotest.Environment(env),
		nsgotest.Storage(map[string]string{"hopper.views.pool.width": "440"}))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.PressAndSettle
	wait("quick-text")
	a.Resize(1180, 720)
	for i := 1; i <= 9; i++ {
		a.Type("id:quick-text", fmt.Sprintf("Request %d", i))
		press("quick-save")
		wait(fmt.Sprintf("item-%d", i))
	}
	// The list has 6 points of right padding inside the saved 440-point panel.
	if width := a.Find("id:pool-list").WindowFrame().Size.Width; width < 433 || width > 435 {
		t.Fatalf("saved pool column width ignored, list width %.1f", width)
	}
	press("scope-today")
	press("pool-filters")
	wait("filters-pin")
	a.ScrollIntoView("id:filters-pin")
	press("filters-pin")
	wait("scope-all")
	press("scope-all")
	press("pool-filters")
	wait("filters-load")
	a.ScrollIntoView("id:filters-load")
	press("filters-load")
	a.WaitFor("text:今日采集  9", 2*time.Second)
	a.ScrollIntoView("id:item-1")
	a.Settle()
	y := a.Find("id:item-1").WindowFrame().Origin.Y
	press("nav-1")
	press("nav-0")
	wait("item-1")
	a.Settle()
	after := a.Find("id:item-1").WindowFrame().Origin.Y
	if after > y+2 || after < y-2 || y >= 720 {
		t.Fatalf("scroll offset not restored, before %.1f after %.1f", y, after)
	}
	press("item-2")
	a.Key("ArrowDown")
	a.Settle()
	a.Key("Enter")
	wait("editor-dialog")
	a.WaitFor("id:editor-dialog >> text:Request 1", 2*time.Second)
}
