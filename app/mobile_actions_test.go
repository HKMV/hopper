package main

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestMobileActions(t *testing.T) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated keyboard and safe-area changes")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en-US", Dark: true, SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, App, nsgotest.Size(360, 760), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	gone := func(id string) {
		t.Helper()
		a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:" + id) })
	}
	checkPanel := func(id, save string) {
		t.Helper()
		wait(id + "-body")
		if a.Exists("id:" + id + "-close") {
			t.Fatalf("unexpected mobile close on %s", id)
		}
		wait(save)
		a.Advance(600 * time.Millisecond)
		body := a.Find("id:" + id + "-body").WindowFrame()
		button := a.Find("id:" + save).WindowFrame()
		bottom := 760 - max(env.SafeArea.Bottom, env.KeyboardHeight)
		end := body.Origin.Y + body.Size.Height
		if body.Origin.Y < env.SafeArea.Top || body.Size.Width != 360 || end < bottom-1 || end > bottom+1 || button.Origin.Y+button.Size.Height > bottom {
			t.Fatalf("%s body %+v or footer %+v not bottom aligned", id, body, button)
		}
		if save == "direct-apply" || save == "board-save" {
			if button.Origin.X != 16 || button.Size.Width != 328 || button.Size.Height != 48 || a.Exists("id:direct-cancel") || a.Exists("id:board-cancel") {
				t.Fatalf("%s expected one full-width action: %+v", id, button)
			}
		}
		if a.Exists("id:editor-dialog") {
			t.Fatal("opening an action also opened the editor")
		}
	}
	wait("quick-text")
	a.Resize(360, 760)
	a.Type("id:quick-text", "Review")
	press("quick-save")
	wait("item-1")
	a.Type("id:quick-text", "Release")
	press("quick-save")
	wait("item-2")
	oldestFirst := func() bool {
		return a.Find("id:item-1").WindowFrame().Origin.Y < a.Find("id:item-2").WindowFrame().Origin.Y
	}
	if oldestFirst() {
		t.Fatal("expected newest request at the top")
	}
	press("pool-filters")
	checkPanel("pool-filters-panel", "filters-results")
	press("pool-sort")
	press("pool-sort-number")
	press("filters-results")
	gone("pool-filters-panel")
	a.WaitUntil(time.Second, oldestFirst)
	press("clear-filters")
	a.WaitUntil(time.Second, func() bool { return !oldestFirst() })
	a.LongPress("id:item-2")
	checkPanel("assignment-panel", "direct-apply")
	a.Type("id:direct-owner", "Ava")
	env.KeyboardHeight = 300
	a.SetEnvironment(env)
	checkPanel("assignment-panel", "direct-apply")
	env.KeyboardHeight = 0
	a.SetEnvironment(env)
	checkPanel("assignment-panel", "direct-apply")
	a.Pan("id:assignment-panel-handle", core.Point{Y: 20}, core.Point{Y: 130})
	press("action-keep")
	gone("action-discard")
	press("direct-apply")
	gone("assignment-panel")
	gone("item-2")
	selectSection(a, 1)
	press("lane-1")
	wait("item-2")
	a.LongPress("id:item-2")
	checkPanel("board-actions", "board-save")
	press("board-clear-owner")
	a.Back()
	press("action-discard-confirm")
	gone("board-actions")
	a.WaitFor("id:item-2 >> text:Ava", time.Second)

	// The shared card on the people page also has a long-press menu. The
	// reduced-motion path uses a stationary bottom dialog with the same insets.
	env.ReduceMotion = true
	a.SetEnvironment(env)
	selectSection(a, 2)
	wait("item-2")
	a.ScrollIntoView("id:item-2")
	a.Settle()
	a.LongPress("id:item-2")
	checkPanel("board-actions", "board-save")
	press("board-clear-owner")
	a.Type("id:board-owner", "Owen")
	env.KeyboardHeight = 270
	a.SetEnvironment(env)
	checkPanel("board-actions", "board-save")
	press("board-save")
	gone("board-actions")
	a.WaitFor("id:item-2 >> text:Owen", 2*time.Second)
}

func TestTabletPoolActions(t *testing.T) {
	if nsgotest.Target() != "" {
		t.Skip("requires a simulated tablet with changing window size")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(1024, 768), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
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
	selectSection(a, 1)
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

// Exercise the actual backdrop hit target. Pressing the still-mounted home
// screen by ID could otherwise go through the modal in a headless test.
func pressPanelBackdrop(a *nsgotest.App, id string) {
	a.Advance(500 * time.Millisecond)
	a.PressAt("id:"+id+"-handle", core.Point{X: 110, Y: -14})
}

func TestPanelDismissal(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(390, 844), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	gone := func(id string) { t.Helper(); a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:" + id) }) }
	wait("new")
	a.Resize(390, 844)
	wait("tab-bar")
	a.Type("id:quick-text", "Delivery")
	press("quick-save")
	wait("item-1")
	press("expand-quick")
	wait("quick-save")
	a.Advance(250 * time.Millisecond)
	a.Screenshot("quick-expanded")
	press("expand-quick")
	gone("quick-save")
	a.Advance(250 * time.Millisecond)
	press("pool-filters")
	wait("filters-results")
	a.Advance(500 * time.Millisecond)
	a.Screenshot("panel-filters")
	pressPanelBackdrop(a, "pool-filters-panel")
	gone("pool-filters-panel")
	press("new")
	wait("editor-expand")
	a.Advance(450 * time.Millisecond)
	a.Type("id:text", "Logistics")
	press("choose-project")
	wait("option-search")
	a.Settle()
	a.Screenshot("panel-project")
	pressPanelBackdrop(a, "editor-dialog")
	wait("editor-expand")
	a.WaitFor("id:editor-dialog >> text:Logistics", time.Second)
	pressPanelBackdrop(a, "editor-dialog")
	wait("draft-continue")
	press("draft-continue")
	wait("editor-expand")
	a.Advance(500 * time.Millisecond)
	if nsgotest.Target() == "" {
		a.Back()
	} else {
		a.Key("escape")
	}
	wait("draft-discard")
	press("draft-discard")
	gone("editor-dialog")
	press("new")
	wait("editor-expand")
	a.Advance(500 * time.Millisecond)
	a.Pan("id:editor-dialog-handle", core.Point{Y: 30}, core.Point{Y: 230})
	gone("editor-dialog")
}

func TestAccessiblePanel(t *testing.T) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated screen reader and reduced motion")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", ScreenReader: true, ReduceMotion: true}
	a := nsgotest.Start(t, App, nsgotest.Size(360, 760), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 2*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	press("new")
	wait("editor-dialog-dismiss")
	a.WaitFor("id:editor-dialog-dismiss >> text:Cancel", time.Second)
	a.Type("id:text", "Review")
	press("choose-owner")
	wait("option-search")
	press("editor-dialog-dismiss")
	wait("editor-expand")
	press("editor-dialog-dismiss")
	press("draft-continue")
	wait("editor-expand")
	env.ScreenReader = false
	a.SetEnvironment(env)
	a.Settle()
	if a.Exists("id:editor-dialog-dismiss") || a.Exists("id:editor-dialog-close") {
		t.Fatal("unexpected visible close after screen reader stopped")
	}
	pressPanelBackdrop(a, "editor-dialog")
	press("draft-continue")
	wait("editor-expand")
	a.Pan("id:editor-dialog-handle", core.Point{Y: 30}, core.Point{Y: 140})
	press("draft-discard")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
}
