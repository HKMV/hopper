package editor

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func SplitFlow(t *testing.T, root uitest.View) {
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
			a.Press("id:new")
			uitest.ExpandNew(a)
			a.WaitFor("id:editor-dialog", time.Second)

			a.WaitFor("id:text", 3*time.Second)
			a.Press("id:text")
			a.Type("id:text", "批次筛选；导出已筛选数据")
			a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:paste") })
			a.ScrollIntoView("id:open-split")
			a.Press("id:open-split")
			press := func(id string) {
				t.Helper()
				a.WaitFor("id:"+id, 3*time.Second)
				if width >= 820 || id != "split-local" {
					a.ScrollIntoView("id:" + id)
				}
				a.Press("id:" + id)
			}
			press("split-local")
			a.WaitFor("id:split-edit-T2", time.Second)
			a.Screenshot(fmt.Sprintf("split-list-%d", width))
			if width < 820 {
				press("split-edit-T1")
			}
			press("split-need-T2")
			a.WaitFor("id:split-linked-T2", time.Second)
			if width < 820 {
				a.Press("id:split-next")
			} else {
				press("split-edit-T2")
			}
			press("split-need-T1")
			a.WaitFor("id:split-error", time.Second)
			press("split-linked-T1")
			if width < 820 {
				a.Press("id:split-list")
			}
			a.WaitFor("id:split-ready", time.Second)
			a.Screenshot(fmt.Sprintf("split-edit-%d", width))
			a.Press("id:split-save")
			a.WaitFor("id:item-1", 3*time.Second)
			a.WaitFor("id:item-2", time.Second)
			a.WaitFor("id:item-3", time.Second)
			a.Screenshot(fmt.Sprintf("split-pool-%d", width))
			press("fold-1")
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-2") && !a.Exists("id:item-3") })
			press("fold-1")
			a.WaitFor("id:item-3", time.Second)
			a.Press("id:item-1")
			if width >= 820 {
				a.Press("id:assign")
			}
			press("open-split")
			press("split-local")
			a.WaitFor("id:split-error", time.Second)
			if a.Exists("id:split-select-T1") || a.Exists("id:split-select-T2") {
				t.Fatal("reimport should reuse both tasks")
			}
			a.Screenshot(fmt.Sprintf("split-repeat-%d", width))
		})
	}
}
