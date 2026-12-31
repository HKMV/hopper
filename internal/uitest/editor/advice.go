package editor

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Advice(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width < 820 {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.ScrollAndPress
	wait("quick-text")
	a.Resize(core.Points(width), 780)
	a.Screenshot(fmt.Sprintf("inbox-%d", width))
	if width >= 820 {
		a.Type("id:quick-text", "核对订单")
		a.Key("Shift+Enter")
		a.Type("id:quick-text", "更新审批记录")
	} else {
		a.Type("id:quick-text", "核对订单\n更新审批记录")
	}
	a.Settle()
	a.Screenshot(fmt.Sprintf("quick-split-%d", width))
	a.Press("id:quick-split")
	wait("split-edit-T2")
	press("split-clear")
	wait("split-clear-confirm")
	a.Press("id:split-clear-confirm")
	a.Press("id:split-back")
	wait("cancel")
	a.Press("id:cancel")
	wait("quick-text")
	a.WaitFor("text:核对订单", time.Second)
	a.Clear("id:quick-text")
	const task = "核对订单中的物料编码"
	a.Type("id:quick-text", task)
	a.Press("id:capture")
	uitest.ExpandNew(a)
	a.WaitFor("id:editor-dialog >> text:"+task, 2*time.Second)
	press("open-advice")
	wait("advice-error")
	a.Press("id:advice-back")
	wait("owner")
	a.Type("id:owner", "林川")
	a.Type("id:days", "1.5")
	press("open-advice")
	press("apply-advice-0")
	press("undo-advice")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:undo-advice") })
	press("open-advice")
	press("apply-advice-0")
	wait("undo-advice")
	a.Press("id:save")
	wait("item-1")
	a.Press("id:item-1")
	press("toggle")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	uitest.SelectSection(a, 0)
	wait("quick-text")
	a.Press("id:new")
	uitest.ExpandNew(a)
	wait("text")
	a.Type("id:text", task)
	press("open-advice")
	wait("apply-advice-0")
	wait("evidence-1")
	a.WaitFor("text:预计 1.5 人天", 2*time.Second)
	a.Screenshot(fmt.Sprintf("advice-%d", width))
	a.Press("id:advice-back")
	wait("save")
	a.Press("id:save")
	wait("item-2")
	a.Screenshot(fmt.Sprintf("queue-%d", width))
	a.Type("id:pool-search", "no-such-request")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:item-2") })
	a.Press("id:clear-search")
	wait("item-2")
	if width >= 820 {
		press("pool-advice")
		wait("apply-advice-0")
	}
}
