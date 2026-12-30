package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestControlTargets(t *testing.T)       { checkControlTargets(t, 1180) }
func TestControlTargetsTablet(t *testing.T) { checkControlTargets(t, 1024) }
func TestControlTargetsPhone(t *testing.T)  { checkControlTargets(t, 320) }

func checkControlTargets(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en-US"}
	if width == 1024 {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomTablet
	}
	if width == 320 {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomPhone
		env.Dark = true
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(core.Points(width), 780)
	check := func(ids ...string) {
		t.Helper()
		a.Settle()
		for _, id := range ids {
			b := a.Find("id:" + id).WindowFrame()
			size := core.Points(36)
			// A real browser keeps its desktop idiom even at tablet width.
			if width < 820 || (width == 1024 && nsgotest.Target() == "") {
				size = 44
			}
			if b.Size.Height < size || b.Size.Width < size || b.Origin.X < 0 || b.Origin.X+b.Size.Width > core.Points(width)+1 {
				t.Errorf("%s outside target bounds: %+v", id, b)
			}
			if id != "new" && id != "settings" && b.Size.Height != size {
				t.Errorf("%s height = %v, want %v", id, b.Size.Height, size)
			}
		}
	}
	check("new", "open-finder", "settings", "manage-projects", "quick-paste")
	a.Press("id:manage-projects")
	a.WaitFor("id:directory-save", 3*time.Second)
	check("close-directory", "directory-save", "directory-help", "directory-name")
	const help = "id:directory-help"
	const detail = "text:Renaming updates linked requests."
	if !a.Exists("text:Only unused entries can be deleted.") || a.Exists(detail) {
		t.Fatalf("unexpected initial state: %v", a.Texts())
	}
	if width == 1180 {
		a.Advance(400 * time.Millisecond)
		a.Hover(help)
		a.Advance(750 * time.Millisecond)
		a.WaitFor(detail, 2*time.Second)
		a.Screenshot("controls-tooltip")
		a.HoverOut()
		a.Advance(250 * time.Millisecond)
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists(detail) })
	}
	a.Press(help)
	a.WaitFor("id:directory-detail", time.Second)
	a.WaitFor(detail, time.Second)
	a.Settle()
	a.Screenshot(fmt.Sprintf("controls-help-%d", width))
	a.Press(help)
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:directory-detail") })
}
