package pool

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Actions(t *testing.T, root uitest.View, width int) {
	phone := width < 820
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if phone {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	scroll := controls.ScrollAndPress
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
		press("direct-open")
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
	uitest.SelectSection(a, 1)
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
	uitest.SelectSection(a, 0)
	wait("quick-text")
}

func TabletActions(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires a simulated tablet with changing window size")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(1024, 768), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	wait("quick-text")
	a.Type("id:quick-text", "平板分派")
	press("quick-save")
	wait("item-1")
	press("pool-filters")
	wait("pool-sort")
	if a.Exists("id:pool-filters-panel") {
		t.Fatal("wide tablet unexpectedly opened a sheet")
	}
	press("pool-filters")
	press("direct-open")
	wait("direct-owner")
	if a.Exists("id:assignment-panel") {
		t.Fatal("wide tablet should use the inspector")
	}
	press("direct-cancel")
	a.Resize(768, 1024)
	press("direct-1")
	wait("assignment-panel")
	a.Type("id:direct-owner", "林川")
	a.Resize(1024, 768)
	wait("direct-cancel")
	a.WaitFor("text:林川", time.Second)
	a.Resize(768, 1024)
	wait("assignment-panel")
	a.WaitFor("id:assignment-panel >> text:林川", time.Second)
	if a.Exists("id:direct-cancel") {
		t.Fatal("tablet kept desktop footer in portrait")
	}
	press("direct-apply")
	a.WaitFor("text:已更新 1 项", 3*time.Second)
	uitest.SelectSection(a, 1)
	press("lane-1")
	wait("item-1")
	a.Resize(1024, 768)
	wait("board-column-2")
	a.WaitFor("id:board-column-1 >> text:林川", 3*time.Second)
	press("board-more-1")
	wait("board-actions-close")
	press("board-clear-owner")
	a.Type("id:board-owner", "Alina")
	a.WaitFor("id:board-actions >> text:Alina", time.Second)
	a.Resize(768, 1024)
	a.WaitFor("id:board-actions >> text:Alina", time.Second)
	if a.Exists("id:board-actions-close") {
		t.Fatal("wide close button survived rotation")
	}
	a.Resize(1024, 768)
	wait("board-actions-close")
	a.WaitFor("id:board-actions >> text:Alina", time.Second)
	press("board-save")
	a.WaitFor("id:board-column-1 >> text:Alina", 3*time.Second)
}
