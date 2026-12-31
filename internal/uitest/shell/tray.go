package shell

import (
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

const closeKey = "hopper.ui.closeAction"

func startDesktop(t *testing.T, root uitest.View, action string) *nsgotest.App {
	t.Helper()
	opts := []nsgotest.Option{nsgotest.Size(1180, 780), nsgotest.Storage(map[string]string{
		closeKey: action, "hopper.updates.mode": "off",
	})}
	if nsgotest.Target() == "" {
		opts = append(opts, nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}))
	} else if nsgotest.Target() != "windows" && nsgotest.Target() != "macos" && nsgotest.Target() != "linux" {
		t.Skip("requires a desktop window")
	}
	a := nsgotest.StartApp(t, func(cx *core.Scope) { cx.SetMainView(root) }, opts...)
	a.WaitFor("id:settings", 5*time.Second)
	if icons := a.Trays(); len(icons) != 1 || len(icons[0].Icon) == 0 || icons[0].Tooltip != "Hopper" {
		t.Fatalf("expected one Hopper tray icon, got %d", len(icons))
	}
	return a
}

func TrayClose(t *testing.T, root uitest.View) {
	a := startDesktop(t, root, "")
	c := uitest.ByID(t, a, 3*time.Second)
	window := a.Surface("index:0")
	closeWindow := func() {
		t.Helper()
		if window.Close() || a.Quits != 0 {
			t.Fatal("closing the window ended the session")
		}
		a.Settle()
	}
	check := func(want nsgotest.WindowAction) {
		t.Helper()
		a.WaitUntil(3*time.Second, func() bool {
			commands := window.Window()
			return len(commands) > 0 && commands[len(commands)-1].Action == want
		})
		if a.Exists("id:close-dialog") || a.Quits != 0 {
			t.Fatalf("unexpected close prompt or quit after %s", want)
		}
	}
	closeWindow()
	c.Wait("close-remember")
	a.Screenshot("close-window")
	c.PressAndSettle("close-remember")
	closeWindow()
	if !a.Find("id:close-remember").Props.Checked {
		t.Fatal("second close replaced the active prompt")
	}
	c.PressAndSettle("close-cancel")
	closeWindow()
	if a.Find("id:close-remember").Props.Checked {
		t.Fatal("cancel retained the checkbox")
	}
	c.PressAndSettle("close-tray")
	check(nsgotest.WindowHide)
	a.ClickTray("index:0", core.MouseButtonLeft)
	check(nsgotest.WindowOrderFront)
	closeWindow()
	c.Press("close-remember")
	c.Press("close-tray")
	check(nsgotest.WindowHide)
	a.ClickTray("index:0", core.MouseButtonLeft)
	check(nsgotest.WindowOrderFront)
	closeWindow()
	check(nsgotest.WindowHide)
	if nsgotest.Target() == "" {
		if mode, _ := a.Storage().GetItem(closeKey); mode != "tray" {
			t.Fatalf("remembered action = %q", mode)
		}
		a.ClickTray("index:0", core.MouseButtonRight)
		a.ChoosePopup("显示 Hopper")
	} else {
		a.ClickTray("index:0", core.MouseButtonLeft)
	}
	check(nsgotest.WindowOrderFront)
	c.PressAndSettle("settings")
	c.Press("lang-en")
	a.WaitFor("text:Appearance", 3*time.Second)
	c.PressAndSettle("settings-interaction")
	c.Wait("on-close-tray")
	a.Screenshot("close-settings")
	c.Press("on-close-ask")
	a.WaitUntil(3*time.Second, func() bool { return a.Find("id:on-close-ask").Props.Selected })
	a.Resize(320, 640)
	closeWindow()
	c.Wait("close-tray")
	a.Screenshot("close-narrow")
	var edge core.Points
	for _, id := range []string{"close-cancel", "close-quit", "close-tray"} {
		box := a.Find("id:" + id).WindowFrame()
		if box.Origin.X < edge || box.Origin.X+box.Size.Width > 320 || box.Size.Width < 32 {
			t.Fatalf("%s out of bounds: %+v", id, box)
		}
		edge = box.Origin.X + box.Size.Width
	}
	if nsgotest.Target() != "" {
		c.PressAndSettle("close-cancel")
		return
	}
	c.Press("close-remember")
	c.Press("close-quit")
	a.WaitUntil(time.Second, func() bool { return a.Quits == 1 })
	if mode, _ := a.Storage().GetItem(closeKey); mode != "quit" {
		t.Fatalf("quit before saving the choice: %q", mode)
	}
}

func SavedCloseAction(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires simulated tray availability and quit requests")
	}
	for _, action := range []string{"quit", "tray", "unknown"} {
		t.Run(action, func(t *testing.T) {
			a := startDesktop(t, root, action)
			window := a.Surface("index:0")
			closed := window.Close()
			switch action {
			case "quit":
				if !closed || a.Quits != 1 {
					t.Fatal("saved quit did not exit")
				}
			case "tray":
				commands := window.Window()
				if closed || len(commands) == 0 || commands[len(commands)-1].Action != nsgotest.WindowHide {
					t.Fatal("saved tray action did not hide the window")
				}
				a.SetTrayVisible("index:0", false)
				commands = window.Window()
				if commands[len(commands)-1].Action != nsgotest.WindowShow {
					t.Fatal("lost the only way to restore the hidden window")
				}
				window.Close()
				a.WaitFor("id:close-cancel", time.Second)
				if a.Exists("id:close-tray") {
					t.Fatal("offered a missing tray icon")
				}
				a.Press("id:close-cancel")
				a.SetTrayVisible("index:0", true)
				window.Close()
				a.ClickTray("index:0", core.MouseButtonRight)
				a.ChoosePopup("退出 Hopper")
				if a.Quits != 1 {
					t.Fatal("tray quit did not bypass the close preference")
				}
			default:
				a.WaitFor("id:close-remember", time.Second)
				a.Key("escape")
				a.Settle()
				if a.Exists("id:close-dialog") || a.Quits != 0 {
					t.Fatal("Escape did not cancel")
				}
				a.RequestQuit(true)
				if a.Quits != 1 {
					t.Fatal("intercepted system shutdown")
				}
			}
		})
	}
}
