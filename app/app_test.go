package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestMain(m *testing.M) { nsgotest.Main(m) }

// The center command opens a short form on narrow screens. Tests of advanced
// editing explicitly follow the same transition as the user.
func expandNew(a *nsgotest.App) {
	a.WaitFor("id:text", 3*time.Second)
	if a.Exists("id:editor-expand") {
		a.Advance(350 * time.Millisecond)
		a.Press("id:editor-expand")
		a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-expand") && a.Exists("id:open-studio") })
	}
}

func selectSection(a *nsgotest.App, index int) {
	a.Press(fmt.Sprintf("id:nav-%d", index))
}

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

func TestWorkflow(t *testing.T) {
	for _, width := range []int{1180, 390, 320, 820} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
			if width < 820 {
				env.OS = core.OSAndroid
				env.Idiom = core.IdiomPhone
			}
			a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
			a.WaitFor("id:new", 3*time.Second)
			a.Resize(core.Points(width), 780)
			a.Press("id:new")
			expandNew(a)
			a.WaitFor("id:editor-dialog", time.Second)
			a.Screenshot("create-" + fmt.Sprint(width))
			a.Press("id:save")
			if !a.Exists("id:text") {
				t.Fatal("empty text saved")
			}
			a.Type("id:text", "补齐扫码记录")
			a.Type("id:source", "DingTalk")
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
			a.Screenshot("assign-" + fmt.Sprint(width))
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
			selectSection(a, 2)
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
			selectSection(a, 3)
			for _, u := range []string{"0", "1", "2"} {
				a.Press("id:span-" + u)
				a.WaitFor("id:report-1", time.Second)
				checkTimelineAlignment(t, a)
			}
			a.Press("id:report-1")
			a.Press("id:toggle")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
			selectSection(a, 3)
			if a.Exists("id:report-1") {
				t.Fatal("reopened task in report")
			}
			selectSection(a, 1)
			a.WaitFor("id:item-1", time.Second)
		})
	}
}

// TestPhone runs as its own target, since a real backend owns one app per test.
func TestPhone(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(390, 844), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(390, 844)
	a.Press("id:new")
	expandNew(a)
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
	selectSection(a, 2)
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
	selectSection(a, 1)
	a.WaitFor("id:board-more-1", 2*time.Second)
	a.WaitFor("id:item-1", time.Second)
}

// TestWindowShell checks the responsive breakpoint on the same desktop window.
func TestWindowShell(t *testing.T) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(1180, 780)
	a.WaitFor("id:shell", time.Second)
	a.Screenshot("desktop-inbox")
	toggle := "role:button 展开或收起侧栏"
	if a.Exists("role:button Toggle sidebar") {
		toggle = "role:button Toggle sidebar"
	}
	a.Press(toggle)
	a.Advance(500 * time.Millisecond)
	// The animated shell keeps sidebar rows mounted on live targets while clipping the slot.
	a.WaitUntil(2*time.Second, func() bool { return a.Find("id:content-header").Bounds().Size.Width > 1140 })
	a.Screenshot("desktop-collapsed")
	a.Press("id:settings")
	a.WaitFor("id:settings-dialog", time.Second)
	a.Press("id:close-settings")
	a.WaitUntil(time.Second, func() bool {
		return !a.Exists("id:settings-dialog") &&
			a.Find("id:content-header").Bounds().Size.Width > 1140
	})
	a.Press("id:new")
	expandNew(a)
	a.WaitFor("id:editor-dialog", time.Second)
	a.Press("id:cancel")
	a.WaitUntil(time.Second, func() bool {
		return !a.Exists("id:editor-dialog") &&
			a.Find("id:content-header").Bounds().Size.Width > 1140
	})

	a.Press(toggle)
	a.Advance(500 * time.Millisecond)
	a.WaitUntil(2*time.Second, func() bool { return a.Find("id:content-header").Bounds().Size.Width < 980 })
	selectSection(a, 1)
	a.Resize(780, 680)
	// Navigation IDs occur in both shells. Wait for the compact entry point before sending pointer input.
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:shell") && a.Exists("id:nav-2") })
	a.Advance(100 * time.Millisecond)
	a.Press("id:new")
	expandNew(a)
	a.WaitFor("id:text", time.Second)
	a.Type("id:text", "跟踪库存变动")
	a.Resize(1180, 780)
	a.WaitFor("id:shell", time.Second)
	a.WaitFor("id:editor-dialog", time.Second)
	a.Advance(150 * time.Millisecond)
	a.WaitFor("id:save", time.Second)
	a.Press("id:save")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	a.WaitFor("id:item-1", time.Second)
	a.WaitFor("id:shell", time.Second)
	a.Screenshot("desktop-detail")
}

func TestDirectory(t *testing.T) {
	for _, width := range []int{1180, 320} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
			if width < 820 {
				env.OS = core.OSAndroid
				env.Idiom = core.IdiomPhone
			}
			a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
			a.WaitFor("id:new", 3*time.Second)
			a.Resize(core.Points(width), 780)
			open := func(index int, id, title string) {
				if index != 0 {
					selectSection(a, index)
				}
				a.WaitFor("id:"+id, time.Second)
				a.Press("id:" + id)
				a.WaitFor("id:directory-dialog", time.Second)
				a.WaitFor("id:directory-dialog >> text:"+title, time.Second)
				if a.Exists("id:persons") || a.Exists("id:projects") {
					t.Fatal("unexpected directory switch")
				}
			}
			open(0, "manage-projects", "项目维护")
			add := func(name string) {
				a.Type("id:directory-name", name)
				a.Press("id:directory-save")
				a.WaitFor("id:rename-"+name, time.Second)
			}
			add("制造")
			add("电商")
			add("临时项目")
			a.Screenshot(fmt.Sprintf("directory-%d", width))
			a.Press("id:remove-临时项目")
			a.Press("id:confirm-remove")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:confirm-remove") })
			if a.Exists("id:rename-临时项目") {
				t.Fatal("unused project still present")
			}
			a.Press("id:modules-电商")
			add("商城")
			a.Press("id:back-projects")
			a.Press("id:modules-制造")
			if a.Exists("id:rename-商城") {
				t.Fatal("module from another project")
			}
			add("临时模块")
			a.Press("id:remove-临时模块")
			a.Press("id:confirm-remove")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:confirm-remove") })
			add("仓储")
			a.Screenshot(fmt.Sprintf("modules-%d", width))
			a.Press("id:back-projects")
			a.Press("id:close-directory")
			a.WaitFor("id:manage-projects", time.Second)
			open(2, "manage-people", "人员维护")
			add("林川")
			a.Screenshot(fmt.Sprintf("people-%d", width))
			a.Press("id:close-directory")
			a.WaitFor("id:manage-people", time.Second)
			selectSection(a, 0)
			a.Press("id:new")
			expandNew(a)
			a.Type("id:text", "同步库存")
			a.Press("id:suggest-project-电商")
			a.WaitFor("id:suggest-module-商城", time.Second)
			if a.Exists("id:suggest-module-仓储") {
				t.Fatal("wrong module list")
			}
			a.Press("id:suggest-module-商城")
			a.Press("id:suggest-project-制造")
			a.WaitFor("id:suggest-module-仓储", time.Second)
			if a.Exists("id:suggest-module-商城") {
				t.Fatal("previous module suggestions leaked")
			}
			a.Press("id:suggest-module-仓储")
			a.Screenshot(fmt.Sprintf("select-module-%d", width))
			a.Press("id:pick-林川")
			a.Type("id:days", "1")
			a.Press("id:save")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:editor-dialog") })
			selectSection(a, 0)
			open(0, "manage-projects", "项目维护")
			a.WaitFor("text:关联 1 条需求", time.Second)
			a.Press("id:modules-制造")
			a.WaitFor("id:rename-仓储", time.Second)
			a.WaitFor("text:关联 1 条需求", time.Second)
			a.Press("id:rename-仓储")
			a.Type("id:directory-name", "组")
			a.Press("id:directory-save")
			a.WaitFor("id:rename-仓储组", time.Second)
			a.Press("id:back-projects")
			a.Press("id:rename-制造")
			a.Type("id:directory-name", "中心")
			a.Press("id:directory-save")
			a.WaitFor("id:rename-制造中心", time.Second)
			a.Press("id:close-directory")
			a.WaitFor("id:manage-projects", time.Second)
			open(2, "manage-people", "人员维护")
			a.Press("id:rename-林川")
			a.Type("id:directory-name", "新")
			a.Press("id:directory-save")
			a.WaitFor("id:rename-林川新", time.Second)
			a.Press("id:close-directory")
			a.WaitFor("id:manage-people", time.Second)
			for _, index := range []int{1, 3} {
				selectSection(a, index)
				if a.Exists("id:manage-projects") || a.Exists("id:manage-people") {
					t.Fatal("unexpected maintenance action")
				}
			}
			selectSection(a, 0)
			open(0, "manage-projects", "项目维护")
			a.WaitFor("id:modules-制造中心", time.Second)
			a.Press("id:modules-制造中心")
			a.WaitFor("id:rename-仓储组", time.Second)
			if a.Exists("id:rename-临时模块") {
				t.Fatal("deleted module was restored")
			}
			a.Press("id:back-projects")
			a.WaitFor("id:modules-制造中心", time.Second)
			a.Press("id:close-directory")
			a.WaitFor("id:manage-projects", time.Second)
			open(2, "manage-people", "人员维护")
			a.WaitFor("id:rename-林川新", time.Second)
			a.Press("id:close-directory")
		})
	}
}
