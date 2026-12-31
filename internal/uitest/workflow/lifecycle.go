package workflow

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func checkTimelineAlignment(t *testing.T, a *nsgotest.App) {
	t.Helper()
	today := a.Find("id:today").Bounds()
	y := today.Origin.Y + today.Size.Height/2
	for i := 0; i < 3; i++ {
		span := a.Find(fmt.Sprintf("id:span-%d", i)).Bounds()
		if delta := span.Origin.Y + span.Size.Height/2 - y; delta < -1 || delta > 1 {
			t.Errorf("span-%d center offset from today: %v (%+v, %+v)", i, delta, today, span)
		}
	}
}

func Lifecycle(t *testing.T, root uitest.View) {
	for _, width := range []int{1180, 390, 320, 820} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
			if width < 820 {
				env.OS = core.OSAndroid
				env.Idiom = core.IdiomPhone
			}
			a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
			a.WaitFor("id:new", 3*time.Second)
			a.Resize(core.Points(width), 780)
			a.Press("id:new")
			uitest.ExpandNew(a)
			a.WaitFor("id:editor-dialog", time.Second)
			a.Screenshot("create-" + fmt.Sprint(width))
			a.Press("id:save")
			// The editor stays mounted but disables input during async validation.
			a.WaitFor("id:invalid-text", 3*time.Second)
			a.WaitUntil(time.Second, func() bool { return a.Enabled("id:text") })
			a.Type("id:text", "补齐扫码记录")
			a.Type("id:source", "DingTalk")
			a.Type("id:sourcePerson", "苏晴")
			a.Type("id:project", "制造")
			a.Type("id:module", "追溯")
			a.Press("id:later-week")
			a.Press("id:clear-week")
			a.Press("id:save")
			a.WaitFor("id:item-1", time.Second)
			a.Press("id:item-1")
			if width >= 820 {
				a.Press("id:assign")
			}
			a.WaitFor("id:editor-dialog >> text:DingTalk", time.Second)
			a.WaitFor("id:editor-dialog >> text:苏晴", time.Second)
			a.ScrollIntoView("id:sourcePerson")
			a.Settle()
			a.Screenshot("assign-" + fmt.Sprint(width))
			a.ScrollIntoView("id:owner")
			a.Type("id:owner", "林川")
			a.Type("id:days", "0.5")
			a.Press("id:this-week")
			a.Press("id:save")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
			a.WaitFor("id:item-1 >> text:DingTalk", time.Second)
			a.Screenshot("board-" + fmt.Sprint(width))
			if width < 820 {
				a.Press("id:lane-0")
				a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-1") })
				a.Press("id:lane-1")
				a.WaitFor("id:item-1", time.Second)
			}
			a.Press("id:settings")
			a.WaitFor("id:settings-dialog", time.Second)
			a.Screenshot("settings-" + fmt.Sprint(width))
			if width < 820 {
				a.Press("id:settings-appearance")
			}
			for _, key := range []string{"indigo", "violet", "graphite", "coral"} {
				a.Press("id:logo-" + key)
				a.WaitUntil(time.Second, func() bool { return a.Find("id:logo-" + key).Props.Selected })
			}
			a.Press("id:lang-en")
			a.WaitFor("text:Appearance", time.Second)
			a.Press("id:theme-indigo")
			a.Press("id:mode-dark")
			// Check the actual native button face, not just the settings value.
			a.WaitUntil(2*time.Second, func() bool { return a.Find("id:new").Children[0].Style.Background == core.RGB(0xb6b1ff) })
			if width == 1180 || width == 320 {
				a.Screenshot("settings-dark-" + fmt.Sprint(width))
			}
			if width < 820 {
				a.Press("id:settings-back")
			}
			a.Press("id:close-settings")
			a.WaitFor("id:item-1", time.Second)
			a.Screenshot("indigo-" + fmt.Sprint(width))
			a.Press("id:settings")
			if width < 820 {
				a.Press("id:settings-appearance")
			}
			a.WaitFor("text:Appearance", time.Second)
			a.WaitUntil(time.Second, func() bool { return a.Find("id:logo-coral").Props.Selected })
			a.Press("id:lang-zh")
			a.WaitFor("text:外观", time.Second)
			a.Press("id:logo-teal")
			a.WaitUntil(time.Second, func() bool { return a.Find("id:logo-teal").Props.Selected })
			a.Press("id:theme-teal")
			a.WaitUntil(2*time.Second, func() bool { return a.Find("id:new").Children[0].Style.Background == core.RGB(0x69debf) })
			a.Press("id:mode-system")
			if width < 820 {
				a.Press("id:settings-back")
			}
			a.Press("id:close-settings")
			uitest.SelectSection(a, 2)
			a.Press("id:span-2")
			a.WaitFor("id:period-1", time.Second)
			checkTimelineAlignment(t, a)
			a.Screenshot("year-" + fmt.Sprint(width))
			a.Press("id:period-1")
			a.Press("id:period-1")
			a.Press("id:today")
			a.Press("id:item-1")
			a.Press("id:toggle")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
			uitest.SelectSection(a, 3)
			for _, u := range []string{"0", "1", "2"} {
				a.Press("id:span-" + u)
				a.WaitFor("id:report-1", time.Second)
				checkTimelineAlignment(t, a)
			}
			a.Press("id:report-1")
			a.Press("id:toggle")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
			uitest.SelectSection(a, 3)
			if a.Exists("id:report-1") {
				t.Fatal("reopened task in report")
			}
			uitest.SelectSection(a, 1)
			a.WaitFor("id:item-1", time.Second)
		})
	}
}

// Phone runs as its own target, since a real backend owns one app per test.
func Phone(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(390, 844), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(390, 844)
	a.Press("id:new")
	uitest.ExpandNew(a)
	a.Type("id:text", "工单追溯增加班次筛选")
	a.Type("id:project", "制造")
	a.Type("id:owner", "林川")
	a.Type("id:days", "1.5")
	a.Press("id:this-week")
	a.Press("id:save")
	a.WaitFor("id:item-1", time.Second)
	a.Screenshot("phone-board")
	a.Press("id:settings")
	a.Press("id:settings-appearance")
	a.Resize(320, 740)
	a.WaitFor("id:logo-graphite", time.Second)
	a.Press("id:logo-graphite")
	a.WaitUntil(time.Second, func() bool { return a.Find("id:logo-graphite").Props.Selected })
	a.Screenshot("phone-logo")
	a.Resize(390, 844)
	a.Press("id:theme-indigo")
	a.Press("id:mode-dark")
	a.Press("id:lang-en")
	a.WaitFor("text:Appearance", time.Second)
	a.Press("id:settings-back")
	a.Press("id:close-settings")
	a.Resize(320, 740)
	a.Press("id:span-1")
	checkTimelineAlignment(t, a)
	a.Screenshot("phone-month")
	a.Press("id:span-2")
	checkTimelineAlignment(t, a)
	a.Screenshot("phone-year")
	uitest.SelectSection(a, 2)
	a.Press("id:span-0")
	a.WaitFor("id:item-1", time.Second)
	checkTimelineAlignment(t, a)
	a.Screenshot("phone-load")
	a.Press("id:item-1")
	a.WaitFor("text:"+planner.Monday(time.Now()).Format(time.DateOnly), time.Second)
	a.Screenshot("phone-editor")
	a.Resize(1180, 780)
	a.WaitFor("id:toggle", time.Second)
	a.WaitFor("text:"+planner.Monday(time.Now()).Format(time.DateOnly), time.Second)
	a.Screenshot("wide-editor")
	a.Press("id:save")
	// The same card stays mounted behind the editor. Wait for the modal to
	// release the navigation controls before switching back to the board.
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	a.Advance(500 * time.Millisecond)
	if a.Exists("id:shell") {
		a.WaitFor("id:nav-1", 2*time.Second)
	}
	uitest.SelectSection(a, 1)
	a.WaitFor("id:board-more-1", 2*time.Second)
	a.WaitFor("id:item-1", time.Second)
}
