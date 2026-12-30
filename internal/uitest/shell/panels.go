package shell

import (
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Exercise the actual backdrop hit target. Pressing the still-mounted home
// screen by ID could otherwise go through the modal in a headless test.
func pressPanelBackdrop(a *nsgotest.App, id string) {
	a.Advance(500 * time.Millisecond)
	a.PressAt("id:"+id+"-handle", core.Point{X: 110, Y: -14})
}

func PanelDismissal(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(390, 844), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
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

func AccessiblePanel(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated screen reader and reduced motion")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", ScreenReader: true, ReduceMotion: true}
	a := nsgotest.Start(t, root, nsgotest.Size(360, 760), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 2*time.Second)
	wait, press := controls.Wait, controls.Press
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
