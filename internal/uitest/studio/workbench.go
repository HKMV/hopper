package studio

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Workbench(t *testing.T, root uitest.View) {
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

func Reader(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", Dark: true}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 720), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.PressAndSettle
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(320, 720)
	press("new")
	uitest.ExpandNew(a)
	a.Type("id:text", "Orders")
	scroll("open-studio")
	const block = "```sql\nselect id\n\nfrom orders\n```"
	const opening = "R1 Check orders\n\n" + block + "\n\n"
	const long = "R3 Same"
	body := opening + "R2 Export\n" + strings.Repeat(long+"\n", 24) + "R4 Save"
	wait("studio-body")
	a.Type("id:studio-body", body)
	scroll("studio-read")
	wait("reader-directory")
	press("reader-next")
	a.WaitFor("text:"+block, time.Second)
	a.Screenshot("reader-code")
	press("reader-copy-section")
	if nsgotest.Target() == "" {
		a.WaitUntil(time.Second, func() bool { return a.Clipboard == block })
	}
	press("reader-copy-all")
	if nsgotest.Target() == "" {
		a.WaitUntil(time.Second, func() bool { return a.Clipboard == body })
	}
	press("reader-prev")
	a.WaitFor("text:Section 1 / 28", time.Second)
	press("studio-reader-back")
	wait("studio-body")
	press("studio-confirm")
	scroll("studio-body")
	// Keep a long unchanged region above the final replacement.
	a.Select("id:studio-body", len(body), len(body))
	a.Type("id:studio-body", " the receipt")
	scroll("studio-history")
	wait("studio-diff-body-same-0")
	press("studio-next-change")
	a.WaitFor("text:1 / 2", time.Second)
	press("studio-previous-change")
	a.WaitFor("text:2 / 2", time.Second)
	a.WaitFor("id:studio-diff-body-add-2 >> text:R4 Save the receipt", time.Second)
	a.Screenshot("reader-last-change")
	a.WaitUntil(2*time.Second, func() bool {
		row := a.Find("id:studio-diff-body-add-2").WindowFrame()
		scroll := a.Find("id:studio-changes").WindowFrame()
		return row.Origin.Y >= scroll.Origin.Y-1 && row.Origin.Y+row.Size.Height <= scroll.Origin.Y+scroll.Size.Height+1
	})
	press("studio-changes-only")
	if a.Exists("id:studio-diff-body-same-0") {
		t.Fatal("unchanged lines not filtered")
	}
	wait("studio-diff-body-add-2")
	press("studio-changes-only")
	wait("studio-diff-body-same-0")
	press("studio-versions")
	if a.Exists("id:studio-A-1") {
		t.Fatal("version list did not collapse")
	}
	press("studio-versions")
	wait("studio-A-1")
}
