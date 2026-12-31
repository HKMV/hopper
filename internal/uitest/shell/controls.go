package shell

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func ControlTargets(t *testing.T, root uitest.View, width int) {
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
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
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
	if width == 320 {
		a.Screenshot("compact-nav")
	} else if width == 1180 && (nsgotest.Target() == "" || nsgotest.Target() == "web" || nsgotest.Target() == "windows") {
		a.Hover("id:open-finder")
		a.Advance(750 * time.Millisecond)
		a.WaitFor("text:Global search", 2*time.Second)
		a.Screenshot("controls-search-tooltip")
		a.HoverOut()
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists("text:Global search") })
	}
	a.Press("id:manage-projects")
	a.WaitFor("id:directory-save", 3*time.Second)
	check("close-directory", "directory-save", "directory-help", "directory-name")
	const help = "id:directory-help"
	const detail = "text:Renaming updates linked requests."
	if !a.Exists("text:Only unused entries can be deleted.") || a.Exists(detail) {
		t.Fatalf("unexpected initial state: %v", a.Texts())
	}
	// Resizing a desktop browser does not turn its mouse into a touchscreen.
	desktop := env.Idiom == core.IdiomDesktop
	switch nsgotest.Target() {
	case "web", "windows", "linux", "macos":
		desktop = true
	case "android", "ios", "ios_simulator":
		desktop = false
	}
	if desktop {
		if icon := a.Find(help); icon.Events.Pressable() || !icon.Props.Focusable {
			t.Fatal("desktop help must be focusable without a press action")
		}
		a.Advance(400 * time.Millisecond)
		a.Hover(help)
		a.Advance(750 * time.Millisecond)
		a.WaitFor(detail, 2*time.Second)
		if width == 1180 {
			a.Screenshot("controls-tooltip")
		} else if width == 320 {
			a.Screenshot("compact-tooltip")
		}
		a.MouseDown(help, core.MouseButtonLeft)
		a.MouseUp(help, core.MouseButtonLeft)
		a.Settle()
		if a.Exists("id:directory-detail") {
			t.Fatal("desktop click expanded inline help")
		}
		a.HoverOut()
		a.Advance(250 * time.Millisecond)
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists(detail) })
		if nsgotest.Target() == "" {
			for i := 0; i < 10 && !a.Find(help).Focused; i++ {
				a.Key("tab")
			}
			a.WaitFor(detail, time.Second)
			a.Key("tab")
			a.WaitUntil(time.Second, func() bool { return !a.Exists(detail) })
		}
		return
	}
	a.Press(help)
	a.WaitFor("id:directory-detail", time.Second)
	a.WaitFor(detail, time.Second)
	a.Settle()
	a.Screenshot(fmt.Sprintf("controls-help-%d", width))
	a.Press(help)
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:directory-detail") })
}
