package shell

import (
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Window checks the responsive breakpoint on the same desktop window.
func Window(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(1180, 780)
	a.WaitFor("id:shell", time.Second)
	a.Screenshot("desktop-inbox")
	toggle := "role:button 展开或收起侧栏"
	if a.Exists("role:button Toggle sidebar") {
		toggle = "role:button Toggle sidebar"
	}
	a.Press(toggle)
	a.Advance(500 * time.Millisecond)
	// The animated shell keeps sidebar rows mounted on live targets while clipping the slot.
	a.WaitUntil(2*time.Second, func() bool { return a.Find("id:content-header").Bounds().Size.Width > 1140 })
	a.Screenshot("desktop-collapsed")
	a.Press("id:settings")
	a.WaitFor("id:settings-dialog", time.Second)
	a.Press("id:close-settings")
	a.WaitUntil(time.Second, func() bool {
		return !a.Exists("id:settings-dialog") &&
			a.Find("id:content-header").Bounds().Size.Width > 1140
	})
	a.Press("id:new")
	uitest.ExpandNew(a)
	a.WaitFor("id:editor-dialog", time.Second)
	a.Press("id:cancel")
	a.WaitUntil(time.Second, func() bool {
		return !a.Exists("id:editor-dialog") &&
			a.Find("id:content-header").Bounds().Size.Width > 1140
	})

	a.Press(toggle)
	a.Advance(500 * time.Millisecond)
	a.WaitUntil(2*time.Second, func() bool { return a.Find("id:content-header").Bounds().Size.Width < 980 })
	uitest.SelectSection(a, 1)
	a.Resize(780, 680)
	// Navigation IDs occur in both shells. Wait for the compact entry point before sending pointer input.
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:shell") && a.Exists("id:nav-2") })
	a.Advance(100 * time.Millisecond)
	a.Press("id:new")
	uitest.ExpandNew(a)
	a.WaitFor("id:text", time.Second)
	a.Type("id:text", "跟踪库存变动")
	a.Resize(1180, 780)
	a.WaitFor("id:shell", time.Second)
	a.WaitFor("id:editor-dialog", time.Second)
	a.Advance(150 * time.Millisecond)
	a.WaitFor("id:save", time.Second)
	a.Press("id:save")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	a.WaitFor("id:item-1", time.Second)
	a.WaitFor("id:shell", time.Second)
	a.Screenshot("desktop-detail")
}

func AdaptiveNavigation(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated tablet input")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en"}
	a := nsgotest.Start(t, root, nsgotest.Size(768, 1024), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Press("id:nav-1")
	a.WaitFor("id:timeline", time.Second)
	for _, span := range []string{"0", "1", "2"} {
		a.Press("id:span-" + span)
		label := func() string { return a.Find("id:period-label").Text }
		initial := label()
		a.Pan("id:timeline", core.Point{X: 12, Y: 85})
		if label() != initial {
			t.Fatal("vertical scroll moved period")
		}
		a.Pan("id:timeline", core.Point{X: -90})
		if label() == initial {
			t.Fatalf("left swipe did not advance %s", span)
		}
		a.Pan("id:timeline", core.Point{X: 90})
		if label() != initial {
			t.Fatalf("reverse swipe did not restore %s", span)
		}
	}
	a.Press("id:new")
	a.WaitFor("id:editor-expand", time.Second)
	a.Type("id:text", "tablet draft")
	for _, size := range [][2]core.Points{{1024, 768}, {768, 1024}, {1180, 780}} {
		a.Resize(size[0], size[1])
		a.Advance(500 * time.Millisecond)
		a.WaitFor("id:editor-dialog >> text:tablet draft", time.Second)
		if (size[0] >= 820) != a.Exists("id:shell") {
			t.Fatalf("wrong layout at %v", size)
		}
	}
	a.Press("id:cancel")
	a.Press("id:draft-discard")
	a.WaitFor("id:settings", time.Second)
	settings := a.Find("id:settings").WindowFrame()
	newTask := a.Find("id:new").WindowFrame()
	if settings.Origin.Y < 600 || settings.Origin.X > 240 || newTask.Origin.Y > 100 || newTask.Origin.X < 820 {
		t.Fatalf("sidebar settings %+v primary action %+v", settings, newTask)
	}
	a.Key("mod+,")
	a.WaitFor("id:settings-dialog", time.Second)
	a.Key("escape")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:settings-dialog") })
	a.Key("mod+n")
	a.WaitFor("id:open-studio", time.Second)
}
