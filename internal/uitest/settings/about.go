package settings

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func newer(bool) core.UpdateCheck {
	return core.UpdateCheck{Managed: core.UpdaterSelf, App: "Hopper", Current: "0.2.1", Version: "0.3.0", Download: "https://example.invalid/hopper.exe", Size: 100}
}

func About(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width == 320 {
		env.OS, env.Idiom, env.Locale = core.OSAndroid, core.IdiomPhone, "en"
	}
	if width == 768 {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomTablet
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 740), nsgotest.Environment(env))
	c := uitest.ByID(t, a, 4*time.Second)
	c.Wait("settings")
	a.Resize(core.Points(width), 740)
	c.Press("settings")
	c.ScrollAndPressAndSettle("settings-aboutTab")
	c.Wait("update-action")
	for _, id := range []string{"update-action", "update-startup", "about-repo", "about-releases", "about-issues"} {
		c.Wait(id)
		box := a.Find("id:" + id).WindowFrame()
		if box.Origin.X < 0 || box.Origin.X+box.Size.Width > core.Points(width+1) || box.Size.Width < 30 {
			t.Fatalf("%s outside viewport: %+v", id, box)
		}
	}
	a.Screenshot(fmt.Sprintf("about-%d", width))
	if nsgotest.Target() == "" {
		c.PressAndSettle("update-auto")
		// ConfigureUpdates posts the preference change back to the UI thread.
		a.WaitUntil(time.Second, func() bool {
			p := a.Find("id:update-auto").Props
			return p.Checked && !p.Disabled
		})
	}
	c.PressAndSettle("update-startup")
	a.WaitUntil(time.Second, func() bool { return !a.Find("id:update-startup").Props.Checked })
	c.PressAndSettle("update-startup")
	a.WaitUntil(time.Second, func() bool { return a.Find("id:update-startup").Props.Checked })
	if nsgotest.Target() != "" {
		return
	}
	if a.Find("id:update-auto").Props.Checked {
		t.Fatal("re-enabling checks must not opt into downloads")
	}
	if len(a.UpdateChecks) != 1 || !a.UpdateChecks[0] {
		t.Fatalf("startup checks: %v", a.UpdateChecks)
	}
	c.Wait("update-current")
	a.Update = newer
	c.Press("update-action")
	c.Wait("update-available")
	if len(a.UpdateChecks) != 2 || a.UpdateChecks[1] {
		t.Fatalf("manual checks: %v", a.UpdateChecks)
	}
	a.DownloadUpdate = func(context.Context, core.UpdateCheck, func(int64, int64)) error { return errors.New("bad digest") }
	c.Press("update-action")
	c.Wait("update-downloadError")
	if len(a.Installs) != 0 {
		t.Fatal("installed a failed download")
	}
	a.DownloadUpdate = nil
	c.Press("update-action")
	c.Wait("update-available")
	c.Press("update-action")
	c.Wait("update-ready")
	a.InstallPackage = func(string) error { return errors.New("busy") }
	c.Press("update-action")
	c.Wait("update-installError")
	a.InstallPackage = nil
	c.Press("update-action")
	a.WaitUntil(time.Second, func() bool { return len(a.Installs) == 2 })
}

func UpdatePrompt(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires a controllable platform updater")
	}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 780), nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}))
	a.Update = newer
	a.WaitFor("text:查看更新", 4*time.Second)
	a.Press("text:查看更新")
	a.WaitFor("id:update-available", time.Second)
	if len(a.Installs) != 0 {
		t.Fatal("startup installed without consent")
	}
}

// The headless platform records installer requests without launching real executables.
func AutomaticUpdates(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires a controllable platform updater")
	}
	for _, mode := range []string{"auto", "cancel", "off", "android", "web", "offline", "readonly"} {
		t.Run(mode, func(t *testing.T) {
			pref := "auto"
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
			if mode == "off" {
				pref = "off"
			}
			if mode == "android" {
				env.OS = core.OSAndroid
			}
			if mode == "web" {
				env.OS = core.OSWeb
			}
			options := []nsgotest.Option{nsgotest.Size(1180, 780), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.updates.mode": pref})}
			if mode == "readonly" {
				options = append(options, nsgotest.UpdaterState(core.UpdaterState{Managed: core.UpdaterPage}))
			}
			a := nsgotest.Start(t, root, options...)
			a.Update = newer
			if mode == "web" {
				a.Update = func(bool) core.UpdateCheck { return core.UpdateCheck{Restart: true, Managed: core.UpdaterSelf} }
			}
			if mode == "offline" {
				a.Update = func(bool) core.UpdateCheck { return core.UpdateCheck{Err: errors.New("offline")} }
			}
			c := uitest.ByID(t, a, 4*time.Second)
			c.Press("settings")
			c.PressAndSettle("settings-aboutTab")
			switch mode {
			case "off":
				c.Wait("update-idle")
				if len(a.UpdateChecks) != 0 || a.Find("id:update-startup").Props.Checked {
					t.Fatal("unexpected startup check")
				}
				c.Press("update-action")
				c.Wait("update-available")
				if len(a.UpdateChecks) != 1 || a.UpdateChecks[0] {
					t.Fatal("manual check disabled")
				}
			case "web":
				c.Wait("update-reload")
				if a.Restarts != 0 {
					t.Fatal("web page refreshed without confirmation")
				}
				c.Press("update-action")
				a.WaitUntil(time.Second, func() bool { return a.Restarts == 1 })
			case "offline":
				c.Wait("update-checkError")
				a.Update = newer
				c.Press("update-action")
				c.Wait("update-available")
			case "readonly":
				c.Wait("update-manual")
				if a.Exists("id:update-auto") || len(a.Installs) != 0 {
					t.Fatal("offered self-update on read-only install")
				}
			case "android":
				c.Wait("update-ready")
				if len(a.Installs) != 0 {
					t.Fatal("Android installer was launched in the background")
				}
			default:
				c.Wait("update-scheduled")
				if len(a.Installs) != 0 || !a.Find("id:update-auto").Props.Checked {
					t.Fatal("premature install or preference lost")
				}
				want := 1
				if mode == "cancel" {
					c.Press("update-auto")
					c.Wait("update-available")
					want = 0
				}
				a.RequestQuit(false)
				if len(a.Installs) != want || a.Restarts != 0 {
					t.Fatalf("unexpected quit: %d installs, %d restarts", len(a.Installs), a.Restarts)
				}
			}
		})
	}
}
