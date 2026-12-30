package directory

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Maintenance(t *testing.T, root uitest.View) {
	for _, width := range []int{1180, 320} {
		t.Run(fmt.Sprint(width), func(t *testing.T) {
			env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
			if width < 820 {
				env.OS = core.OSAndroid
				env.Idiom = core.IdiomPhone
			}
			a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
			a.WaitFor("id:new", 3*time.Second)
			a.Resize(core.Points(width), 780)
			open := func(index int, id, title string) {
				if index != 0 {
					uitest.SelectSection(a, index)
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
			uitest.SelectSection(a, 0)
			a.Press("id:new")
			uitest.ExpandNew(a)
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
			uitest.SelectSection(a, 0)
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
				uitest.SelectSection(a, index)
				if a.Exists("id:manage-projects") || a.Exists("id:manage-people") {
					t.Fatal("unexpected maintenance action")
				}
			}
			uitest.SelectSection(a, 0)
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

func BackProtection(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en"}
	a := nsgotest.Start(t, root, nsgotest.Size(360, 780), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	wait("manage-projects")
	a.Resize(360, 780)
	press("manage-projects")
	wait("directory-name")
	a.Type("id:directory-name", "Portal")
	press("directory-save")
	press("modules-Portal")
	wait("back-projects")
	a.Type("id:directory-name", "Checkout")
	a.Back()
	wait("directory-discard")
	press("directory-stay")
	press("directory-save")
	wait("rename-Checkout")
	press("rename-Checkout")
	a.Type("id:directory-name", " changed")
	press("back-projects")
	press("directory-discard")
	press("modules-Portal")
	wait("rename-Checkout")
	a.Back()
	wait("modules-Portal")
	a.Back()
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:directory-dialog") })
}
