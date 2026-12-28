package main

import (
	"fmt"
	"github.com/HKMV/hopper/internal/planner"
	"strings"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestMain(m *testing.M) { nsgotest.Main(m) }

func TestWorkflow(t *testing.T) {
	for _, width := range []int{1180, 390, 320, 820} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
			if width < 820 {
				env.OS = core.OSAndroid
				env.Idiom = core.IdiomPhone
			}
			a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
			a.Resize(core.Points(width), 780)
			a.Press("id:new")
			a.Press("id:save")
			if !a.Exists("id:text") {
				t.Fatal("empty text saved")
			}
			a.Type("id:text", "补齐扫码记录")
			a.Type("id:project", "制造")
			a.Type("id:module", "追溯")
			a.Press("id:save")
			a.Press("id:item-1")
			if width >= 820 {
				a.Press("id:assign")
			}
			a.Type("id:owner", "林川")
			a.Type("id:days", "0.5")
			a.Press("id:this-week")
			a.Press("id:save")
			a.WaitFor("id:item-1", time.Second)
			a.Screenshot("board-" + fmt.Sprint(width))
			a.Press("id:settings")
			a.Press("id:lang-en")
			a.WaitFor("text:Appearance", time.Second)
			a.Press("id:theme-indigo")
			a.Press("id:mode-dark")
			a.Press("id:close-settings")
			a.WaitFor("id:item-1", time.Second)
			a.Screenshot("indigo-" + fmt.Sprint(width))
			value, ok := a.Storage().GetItem("hopper.preferences")
			if !ok || !strings.Contains(value, "indigo") || !strings.Contains(value, "dark") {
				t.Fatal("appearance was not persisted")
			}
			a.Press("id:settings")
			a.Press("id:lang-zh")
			a.WaitFor("text:外观", time.Second)
			a.Press("id:theme-teal")
			a.Press("id:mode-system")
			a.Press("id:close-settings")
			a.Press("id:nav-2")
			a.Press("id:span-2")
			a.WaitFor("id:period-1", time.Second)
			a.Screenshot("year-" + fmt.Sprint(width))
			a.Press("id:period-1")
			a.Press("id:period-1")
			a.Press("id:today")
			a.Press("id:item-1")
			a.Press("id:toggle")
			a.Press("id:nav-3")
			for _, u := range []string{"0", "1", "2"} {
				a.Press("id:span-" + u)
				a.WaitFor("id:report-1", time.Second)
			}
			a.Press("id:report-1")
			a.Press("id:toggle")
			a.Press("id:nav-3")
			if a.Exists("id:report-1") {
				t.Fatal("reopened task in report")
			}
			if _, ok := a.Storage().GetItem("hopper.tasks"); !ok {
				t.Fatal("missing local data")
			}
		})
	}
}

// TestPhone runs as its own target, since a real backend owns one app per test.
func TestPhone(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(390, 844), nsgotest.Environment(env))
	a.Resize(390, 844)
	a.Press("id:new")
	a.Type("id:text", "工单追溯增加班次筛选")
	a.Type("id:project", "制造")
	a.Type("id:owner", "林川")
	a.Type("id:days", "1.5")
	a.Press("id:this-week")
	a.Press("id:save")
	a.WaitFor("id:item-1", time.Second)
	a.Screenshot("phone-board")
	a.Press("id:settings")
	a.Press("id:theme-indigo")
	a.Press("id:mode-dark")
	a.Press("id:lang-en")
	a.WaitFor("text:Appearance", time.Second)
	a.Press("id:close-settings")
	a.Resize(320, 740)
	a.Press("id:span-1")
	a.Screenshot("phone-month")
	a.Press("id:span-2")
	a.Screenshot("phone-year")
	a.Press("id:nav-2")
	a.Press("id:span-0")
	a.WaitFor("id:item-1", time.Second)
	a.Screenshot("phone-load")
	a.Press("id:item-1")
	a.WaitFor("text:"+planner.Monday(time.Now()).Format(time.DateOnly), time.Second)
	a.Screenshot("phone-editor")
	a.Resize(1180, 780)
	a.WaitFor("id:toggle", time.Second)
	a.WaitFor("text:"+planner.Monday(time.Now()).Format(time.DateOnly), time.Second)
	a.Screenshot("wide-editor")
	a.Press("id:save")
	a.WaitFor("id:item-1", time.Second)
	a.Press("id:nav-1")
	a.WaitFor("id:item-1", time.Second)
}
