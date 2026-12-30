package main

import (
	"fmt"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
	"testing"
	"time"
)

func TestStudio(t *testing.T) {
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
			a.Press("id:new")
			expandNew(a)
			a.WaitFor("id:editor-dialog", time.Second)

			a.Type("id:text", "发货单增加批次筛选")
			a.Press("id:open-studio")
			a.WaitFor("id:studio-body", 2*time.Second)
			a.Screenshot(fmt.Sprintf("studio-%d", width))
			a.Type("id:studio-body", "R1 批次精确匹配，导出保持一致")
			a.Press("id:studio-confirm")
			a.Press("id:studio-technical")
			a.Type("id:studio-body", "R1 查询按单据去重")
			a.Press("id:studio-confirm")
			a.Press("id:studio-ui")
			a.Screenshot(fmt.Sprintf("studio-ui-%d", width))
			a.Press("id:studio-save")
			a.WaitFor("id:item-1", 2*time.Second)
			a.Press("id:item-1")
			if width >= 820 {
				a.Press("id:assign")
			}
			a.WaitFor("id:open-studio", time.Second)
			a.Press("id:open-studio")
			a.WaitFor("text:R1 批次精确匹配，导出保持一致", time.Second)
			a.Press("id:studio-technical")
			a.WaitFor("text:R1 查询按单据去重", time.Second)
			a.Screenshot(fmt.Sprintf("studio-review-%d", width))
		})
	}
}
