package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestSettingsGroups(t *testing.T)      { checkSettingsGroups(t, 1180) }
func TestSettingsGroupsPhone(t *testing.T) { checkSettingsGroups(t, 320) }

func checkSettingsGroups(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width < 820 {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 740), nsgotest.Environment(env))
	wait := func(key string) { t.Helper(); a.WaitFor("id:"+key, 3*time.Second) }
	press := func(key string) { t.Helper(); wait(key); a.Press("id:" + key) }
	wait("settings")
	a.Resize(core.Points(width), 740)
	press("settings")
	wait("display-options")
	a.Settle()
	a.Screenshot(fmt.Sprintf("display-%d", width))
	press("theme-indigo")
	press("mode-dark")
	press("lang-en")
	a.WaitFor("text:Appearance", 2*time.Second)
	a.Settle()
	for _, key := range []string{"settings-appearance", "settings-interaction", "settings-captureTab", "open-ai", "logo-graphite", "lang-en"} {
		box := a.Find("id:" + key).WindowFrame()
		if box.Origin.X < 0 || box.Origin.X+box.Size.Width > core.Points(width+1) || box.Size.Width < 32 || box.Origin.Y < 0 || box.Origin.Y+box.Size.Height > 741 {
			t.Fatalf("%s out of bounds: %+v", key, box)
		}
	}
	a.Screenshot(fmt.Sprintf("display-dark-%d", width))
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
	press("settings-captureTab")
	wait("capture-options")
	press("open-ai")
	press("ai-cancel")
	wait("capture-options")
	press("close-settings")
	press("settings")
	press("settings-interaction")
	wait("reduce-motion")
	checkMotion(true, "reduced")
	press("reduce-motion")
	checkMotion(false, "system")
	press("settings-appearance")
	press("lang-zh")
	a.WaitFor("text:外观", time.Second)
	press("close-settings")
}

func TestSystemMotionPreference(t *testing.T) {
	a := nsgotest.Start(t, App, nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en", ReduceMotion: true}))
	a.WaitFor("id:settings", 3*time.Second)
	a.Press("id:settings")
	a.WaitFor("id:settings-interaction", time.Second)
	a.Press("id:settings-interaction")
	a.WaitFor("text:Reduced motion is enabled on this device.", time.Second)
	if !a.Find("id:reduce-motion").Props.Checked {
		t.Fatal("device preference must override normal animations")
	}
}
