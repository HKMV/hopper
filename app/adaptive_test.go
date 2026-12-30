package main

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestCompactCreate(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, App, nsgotest.Size(390, 844), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	wait("new")
	a.Resize(390, 844)
	wait("tab-bar")
	a.Advance(400 * time.Millisecond)
	if nsgotest.Target() == "" {
		plus := a.Find("id:new").WindowFrame()
		settings := a.Find("id:settings").WindowFrame()
		if plus.Origin.X+plus.Size.Width/2 != 195 || plus.Origin.Y < 730 || settings.Origin.Y > 80 || settings.Origin.X < 300 {
			t.Fatalf("misplaced actions: new %+v settings %+v", plus, settings)
		}
	}
	press("nav-2")
	wait("timeline")
	press("new")
	wait("editor-expand")
	if a.Exists("id:cancel") || a.Exists("id:editor-dialog-close") {
		t.Fatal("redundant new request close button")
	}
	a.Advance(500 * time.Millisecond)
	a.Screenshot("compact-create")
	const text = "Track order delivery"
	a.Type("id:text", text)
	a.WaitFor("text:"+text, time.Second)
	if nsgotest.Target() == "" {
		check := func(bottom core.Points) {
			t.Helper()
			a.Advance(time.Second)
			b := a.Find("id:editor-dialog-body").WindowFrame()
			f := a.Find("id:save").WindowFrame()
			y := b.Origin.Y + b.Size.Height
			if y < bottom-1 || y > bottom+1 || f.Origin.Y+f.Size.Height > bottom || f.Origin.Y < env.SafeArea.Top {
				t.Fatalf("sheet %+v and footer %+v should end at %v", b, f, bottom)
			}
		}
		check(826)
		env.KeyboardHeight = 310
		a.SetEnvironment(env)
		check(534)
		env.KeyboardHeight = 0
		a.SetEnvironment(env)
		check(826)
		a.Pan("id:editor-dialog-handle", core.Point{Y: -90}, core.Point{Y: -250})
		check(826)
		if top := a.Find("id:editor-dialog-body").WindowFrame().Origin.Y; top > 110 {
			t.Fatalf("drawer did not expand: %v", top)
		}
	}
	for _, field := range []struct{ id, name string }{{"project", "Supply"}, {"module", "Dispatch"}, {"owner", "Alex"}} {
		press("choose-" + field.id)
		wait("option-search")
		a.Type("id:option-search", field.name)
		press("option-add")
		a.WaitFor("id:choose-"+field.id+" >> text:"+field.name, time.Second)
	}
	press("choose-project")
	wait("option-search")
	a.Type("id:option-search", "Sales")
	press("option-add")
	wait("choose-module")
	if a.Exists("text:Dispatch") {
		t.Fatal("project switch retained old module")
	}
	press("next-week")
	a.Screenshot("compact-filled")
	press("editor-expand")
	wait("open-studio")
	a.Advance(350 * time.Millisecond)
	for _, v := range []string{text, "Sales", "Alex"} {
		a.WaitFor("id:editor-dialog >> text:"+v, time.Second)
	}
	press("save")
	wait("item-1")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	press("nav-3")
	wait("timeline")
	press("new")
	wait("text")
	a.Advance(500 * time.Millisecond)
	a.Type("id:text", "unsaved")
	if nsgotest.Target() == "" {
		a.Pan("id:editor-dialog", core.Point{Y: 70}, core.Point{Y: 630})
	} else {
		a.Key("escape")
	}
	wait("draft-continue")
	press("draft-continue")
	a.WaitFor("id:editor-dialog >> text:unsaved", time.Second)
	a.Advance(450 * time.Millisecond)
	a.Key("escape")
	press("draft-discard")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	if !a.Find("id:nav-3").Props.Selected {
		t.Fatal("new command changed the selected tab")
	}
}

func TestAdaptiveNavigation(t *testing.T) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated tablet input")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en"}
	a := nsgotest.Start(t, App, nsgotest.Size(768, 1024), nsgotest.Environment(env))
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
