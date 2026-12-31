package editor

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func CompactCreate(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, root, nsgotest.Size(390, 844), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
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
	module := a.Find("id:choose-module").WindowFrame()
	person := a.Find("id:sourcePerson").WindowFrame()
	owner := a.Find("id:choose-owner").WindowFrame()
	if person.Origin.Y < module.Origin.Y+module.Size.Height || person.Origin.Y+person.Size.Height > owner.Origin.Y ||
		person.Origin.Y+person.Size.Height > a.Find("id:save").WindowFrame().Origin.Y {
		t.Fatalf("requester should be visible between module and assignee: %+v, %+v, %+v", module, person, owner)
	}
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
	a.ScrollIntoView("id:sourcePerson")
	a.Type("id:sourcePerson", "Casey")
	a.Settle()
	a.Screenshot("compact-source")
	press("editor-expand")
	wait("open-studio")
	a.Advance(350 * time.Millisecond)
	for _, v := range []string{text, "Sales", "Alex", "Casey"} {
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

func SaveWithSearch(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", Dark: true}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 720), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.PressAndSettle
	newRequest := func(text string) {
		t.Helper()
		press("new")
		wait("text")
		a.Type("id:text", text)
	}
	wait("new")
	a.Resize(320, 720)
	newRequest("Orders")
	press("save")
	wait("item-1")
	a.Type("id:pool-search", "Orders")
	newRequest("Invoices")
	press("save")
	a.WaitFor("text:Saved request #2", 2*time.Second)
	wait("clear-search")
	wait("item-1")
	if a.Exists("id:item-2") {
		t.Fatal("new request was shown despite the active search")
	}
	press("item-1")
	wait("text")
	a.Clear("id:text")
	a.Type("id:text", "Returns")
	press("save")
	a.WaitFor("text:Saved request #1", 2*time.Second)
	wait("clear-search")
	if a.Exists("id:item-1") || a.Exists("id:item-2") {
		t.Fatal("editing reset the active search")
	}
	newRequest("Pending draft")
	a.Back()
	press("draft-keep")
	a.WaitFor("text:Draft saved on this device", 2*time.Second)
	wait("clear-search")
	press("clear-search")
	wait("item-1")
	wait("item-2")
	press("draft-resume-0")
	wait("editor-draft-state")
	a.WaitFor("text:Local draft loaded", 2*time.Second)
	a.Type("id:text", " edited")
	a.WaitFor("text:Unsaved edits", 2*time.Second)
}

func Choices(t *testing.T, root uitest.View, w core.Points) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "zh-CN"}
	if w == 320 {
		env.Idiom = core.IdiomPhone
	}
	if w == 1180 {
		env.OS = core.OSWindows
		env.Idiom = core.IdiomDesktop
	}
	a := nsgotest.Start(t, root, nsgotest.Size(w, 720), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.PressAndSettle
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(w, 720)
	press("new")
	uitest.ExpandNew(a)
	a.Type("id:text", "First line\nOrder")
	a.Type("id:headline", "Custom title")
	a.ScrollIntoView("id:sourcePerson")
	a.Type("id:sourcePerson", "宋琳")
	a.Settle()
	app, person := a.Find("id:source").WindowFrame(), a.Find("id:sourcePerson").WindowFrame()
	last := "module"
	if w < 820 {
		last = "clear-week"
	}
	if app.Origin.Y != person.Origin.Y || app.Origin.Y <= a.Find("id:"+last).WindowFrame().Origin.Y || app.Origin.X+app.Size.Width > person.Origin.X || person.Origin.X+person.Size.Width > w {
		t.Fatalf("source fields misplaced: %+v, %+v", app, person)
	}
	a.Screenshot(fmt.Sprintf("source-%v", w))
	a.ScrollIntoView("id:owner")
	a.Type("id:owner", "Ana")
	a.Type("id:days", "380")
	scroll("this-week")
	a.ScrollIntoView("id:text")
	press("save")
	wait("invalid-days")
	a.WaitUntil(2*time.Second, func() bool { f := a.Find("id:days").WindowFrame(); return f.Origin.Y > 40 && f.Origin.Y < 620 })
	if delta := a.Find("id:days").WindowFrame().Origin.Y - a.Find("id:owner").WindowFrame().Origin.Y; delta > 1 || delta < -1 {
		t.Fatalf("days and owner misaligned: %v", delta)
	}
	a.Screenshot(fmt.Sprintf("editor-invalid-%v", w))
	scroll("effort-2")
	if a.Exists("id:invalid-days") {
		t.Fatal("effort shortcut left invalid state")
	}
	press("save")
	wait("item-1")
	a.WaitFor("id:item-1 >> text:Custom title", time.Second)
	press("new")
	uitest.ExpandNew(a)
	wait("text")
	a.Type("id:text", "Another")
	scroll("choose-owner")
	wait("availability-Ana")
	a.WaitFor("id:availability-Ana >> text:本周 · 可分配 3 天", time.Second)
	a.WaitFor("id:availability-Ana >> text:下周 · 可分配 5 天", time.Second)
	a.Screenshot(fmt.Sprintf("editor-availability-%v", w))
	press("option-Ana")
	wait("clear-owner")
}
