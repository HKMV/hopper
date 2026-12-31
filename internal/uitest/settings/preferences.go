package settings

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/selection"
	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Groups(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width < 820 {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	storage := map[string]string{}
	if nsgotest.Target() == "windows" {
		// The native test host does not implement global shortcut registration.
		// Verify the settings with the shortcut initially disabled instead.
		storage["hopper.preferences"] = `{"Version":1,"Value":{"NoShortcut":true}}`
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 740), nsgotest.Environment(env), nsgotest.Storage(storage))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	wait("settings")
	a.Resize(core.Points(width), 740)
	compact := width < 820
	groups := []string{"settings-appearance", "settings-interaction", "settings-captureTab", "open-ai"}
	checkBounds := func(keys ...string) {
		t.Helper()
		for _, key := range keys {
			wait(key)
			box := a.Find("id:" + key).WindowFrame()
			if box.Origin.X < 0 || box.Origin.X+box.Size.Width > core.Points(width+1) || box.Size.Width < 32 || box.Origin.Y < 0 || box.Origin.Y+box.Size.Height > 741 {
				t.Fatalf("%s out of bounds: %+v", key, box)
			}
		}
	}
	back := func() {
		t.Helper()
		if compact {
			if a.Exists("id:close-settings") {
				t.Fatal("unexpected second exit from mobile settings")
			}
			press("settings-back")
			wait("settings-groups")
		}
	}
	press("settings")
	checkBounds(groups...)
	if compact {
		wait("settings-groups")
		if a.Exists("id:display-options") {
			t.Fatal("phone settings should open at the list of groups")
		}
		var bottom core.Points
		for _, key := range groups {
			box := a.Find("id:" + key).WindowFrame()
			// Adjacent float32 edges can differ by a few ulps at fractional DPI.
			if box.Size.Height < 44 || box.Origin.Y < bottom-0.001 || box.Size.Width < core.Points(width-48) {
				t.Fatalf("%s should be a full-width, separate touch row: %+v", key, box)
			}
			bottom = box.Origin.Y + box.Size.Height
		}
		a.Screenshot(fmt.Sprintf("groups-%d", width))
		press("settings-appearance")
	}
	wait("display-options")
	a.Settle()
	a.Screenshot(fmt.Sprintf("display-%d", width))
	press("theme-indigo")
	press("mode-dark")
	press("lang-en")
	a.WaitFor("text:Appearance", 2*time.Second)
	a.Settle()
	checkBounds("logo-graphite", "lang-en")
	a.Screenshot(fmt.Sprintf("display-dark-%d", width))
	if compact && nsgotest.Target() == "" {
		a.Back()
		wait("settings-groups")
	} else {
		back()
	}
	press("settings-interaction")
	wait("reduce-motion")
	press("density-compact")
	checkMotion := func(reduced bool, want string) {
		t.Helper()
		a.WaitUntil(2*time.Second, func() bool {
			return a.Find("id:reduce-motion").Props.Checked == reduced
		})
		if nsgotest.Target() == "" {
			a.WaitUntil(time.Second, func() bool {
				value, ok := a.Storage().GetItem("hopper.ui.motion")
				return ok && value == want
			})
		}
	}
	press("reduce-motion")
	checkMotion(true, "reduced")
	a.Screenshot(fmt.Sprintf("interaction-%d", width))
	back()
	press("settings-captureTab")
	wait("capture-options")
	if !compact && selection.Available && (nsgotest.Target() == "" || nsgotest.Target() == "windows") {
		checkBounds("capture-copy")
		if a.Find("id:capture-copy").Props.Checked {
			t.Fatal("copy must be opt-in")
		}
		for _, mode := range []string{"on", "off"} {
			press("capture-copy")
			a.WaitUntil(time.Second, func() bool {
				if nsgotest.Target() == "" {
					value, _ := a.Storage().GetItem("hopper.capture.copy")
					if value != mode {
						return false
					}
				}
				return a.Find("id:capture-copy").Props.Checked == (mode == "on")
			})
			if mode == "on" {
				a.Settle()
				a.Screenshot("enhanced-capture")
			}
		}
	}
	back()
	press("open-ai")
	if compact {
		press("ai-back")
		wait("settings-groups")
		press("open-ai")
		wait("ai-endpoint")
		if nsgotest.Target() == "" {
			a.Back()
		} else {
			press("ai-back")
		}
		wait("settings-groups")
	} else {
		press("ai-cancel")
		wait("capture-options")
	}
	press("close-settings")
	press("settings")
	press("settings-interaction")
	wait("reduce-motion")
	checkMotion(true, "reduced")
	press("reduce-motion")
	checkMotion(false, "system")
	back()
	press("settings-appearance")
	press("lang-zh")
	a.WaitFor("text:外观", time.Second)
	back()
	press("close-settings")
}

func SystemMotionPreference(t *testing.T, root uitest.View) {
	a := nsgotest.Start(t, root, nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en", ReduceMotion: true}))
	a.WaitFor("id:settings", 3*time.Second)
	a.Press("id:settings")
	a.WaitFor("id:settings-interaction", time.Second)
	a.Press("id:settings-interaction")
	a.WaitFor("text:Reduced motion is enabled on this device.", time.Second)
	if !a.Find("id:reduce-motion").Props.Checked {
		t.Fatal("device preference must override normal animations")
	}
}

// A tablet can cross the compact breakpoint without leaving the active settings group.
func TabletResize(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("uses a simulated tablet environment")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, root, nsgotest.Size(768, 1024), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	press("settings")
	wait("settings-groups")
	press("settings-interaction")
	wait("interaction-options")
	a.Resize(1024, 768)
	wait("settings-appearance")
	wait("close-settings")
	wait("interaction-options")
	if a.Exists("id:settings-groups") || a.Exists("id:settings-back") {
		t.Fatal("wide tablet should use the settings sidebar")
	}
	a.Resize(768, 1024)
	wait("settings-back")
	if a.Exists("id:close-settings") {
		t.Fatal("tablet kept duplicate close after rotating to portrait")
	}
	wait("interaction-options")
	a.Back()
	wait("settings-groups")
	press("open-ai")
	wait("ai-endpoint")
	const endpoint = "https://example.invalid/v1"
	a.Type("id:ai-endpoint", endpoint)
	a.WaitFor("text:"+endpoint, time.Second)
	a.Resize(1024, 768)
	typing := env
	typing.KeyboardHeight = 280
	a.SetEnvironment(typing)
	a.Settle()
	save := a.Find("id:ai-save").WindowFrame()
	if save.Origin.Y+save.Size.Height > 768-typing.KeyboardHeight || save.Size.Height < 24 {
		t.Fatalf("landscape tablet keyboard obscured save: %+v", save)
	}
	a.SetEnvironment(env)
	a.Resize(768, 1024)
	wait("ai-back")
	if got := a.Find("id:ai-endpoint").Text; got != endpoint {
		t.Fatalf("rotating the tablet lost the unsaved endpoint, got %q", got)
	}
	a.Back()
	press("action-keep")
	if got := a.Find("id:ai-endpoint").Text; got != endpoint {
		t.Fatalf("continuing lost endpoint: %s", got)
	}
	a.Back()
	press("action-discard-confirm")
	wait("settings-groups")
	a.Back()
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:settings-dialog") })
}
