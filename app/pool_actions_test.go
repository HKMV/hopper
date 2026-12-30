package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestPoolActions(t *testing.T)      { checkPoolActions(t, 820) }
func TestPoolActionsPhone(t *testing.T) { checkPoolActions(t, 320) }

func checkPoolActions(t *testing.T, width int) {
	t.Helper()
	phone := width < 820
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if phone {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	footer := scroll
	if phone {
		// Sheet actions are pinned below the scroll view.
		footer = press
	}
	wait("quick-text")
	a.Resize(core.Points(width), 780)
	a.Type("id:quick-text", "订单查询")
	if phone {
		press("quick-save")
	} else {
		a.Key("Enter")
	}
	wait("item-1")
	wait("quick-text")
	a.Type("id:quick-text", "汇总退货")
	press("quick-save")
	wait("item-2")
	wait("quick-text")
	a.Screenshot(fmt.Sprintf("ux-pool-%d", width))
	press("pool-filters")
	wait("pool-scope")
	a.Screenshot(fmt.Sprintf("ux-filters-%d", width))
	scroll("pool-scope")
	a.WaitFor("text:今日采集", 2*time.Second)
	a.Press("text:今日采集")
	a.WaitFor("text:今日采集  2", 2*time.Second)
	footer("filters-reset")
	if phone {
		scroll("direct-2")
	} else {
		press("item-2")
		scroll("direct-open")
	}
	wait("direct-project")
	a.Type("id:direct-project", "制造")
	a.Type("id:direct-module", "仓储")
	scroll("direct-week")
	a.Screenshot(fmt.Sprintf("ux-assign-%d", width))
	press("direct-apply")
	a.WaitFor("text:已更新 1 项", 3*time.Second)
	a.Type("id:pool-search", "仓储")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-1") && a.Exists("id:item-2") })
	press("clear-search")
	wait("item-1")
	press("pool-multi")
	press("pool-all")
	a.Screenshot(fmt.Sprintf("ux-multi-%d", width))
	press("pool-batch")
	wait("direct-owner")
	a.Type("id:direct-owner", "林川")
	scroll("direct-week")
	press("direct-apply")
	a.WaitFor("text:已更新 2 项", 3*time.Second)
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-1") && !a.Exists("id:item-2") })
	selectSection(a, 1)
	if phone {
		press("lane-1")
	}
	wait("item-1")
	wait("item-2")
	a.WaitFor("id:item-2 >> text:林川", time.Second)
	if !phone {
		w := a.Find("id:item-1").Bounds().Size.Width
		t.Logf("820px board card width %.1f", w)
		if w < 208 {
			t.Fatalf("narrow card: %v", w)
		}
	}
	h := a.Find("id:item-1").Bounds().Size.Height
	press("settings")
	press("settings-interaction")
	scroll("density-compact")
	if phone {
		press("settings-back")
	}
	press("close-settings")
	a.WaitUntil(time.Second, func() bool { return a.Find("id:item-1").Bounds().Size.Height < h })
	a.Screenshot(fmt.Sprintf("ux-board-%d", width))
	press("settings")
	press("settings-interaction")
	scroll("density-comfortable")
	if phone {
		press("settings-back")
	}
	press("close-settings")
	a.WaitUntil(time.Second, func() bool { return a.Find("id:item-1").Bounds().Size.Height == h })
	selectSection(a, 0)
	wait("quick-text")
}
