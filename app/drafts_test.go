package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestDrafts(t *testing.T)      { checkDrafts(t, 1180) }
func TestDraftsPhone(t *testing.T) { checkDrafts(t, 320) }

// Exercise the same edit, stage, back and save path on both layouts. A
// successful parent save alone must never silently discard a staged edit.
func checkDrafts(t *testing.T, width int) {
	t.Helper()
	phone := width < 820
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if phone {
		env.OS, env.Idiom = core.OSAndroid, core.IdiomPhone
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	wait("new")
	a.Resize(core.Points(width), 780)
	press("new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "核对订单；导出记录")
	scroll("open-split")
	if phone {
		press("split-local")
	} else {
		scroll("split-local")
	}
	wait("split-edit-T2")
	if phone {
		scroll("split-edit-T1")
		press("split-next")
	} else {
		scroll("split-edit-T2")
	}
	wait("split-title")
	a.Clear("id:split-title")
	a.Type("id:split-title", "生成采购清单")
	if phone {
		a.Screenshot(fmt.Sprintf("candidate-detail-%d", width))
		press("split-prev")
		press("split-next")
		wait("split-title")
		a.WaitFor("text:生成采购清单", 2*time.Second)
		press("split-list")
	}
	scroll("split-clear")
	press("split-clear-cancel")
	wait("split-edit-T2")
	press("split-back")
	wait("staged-count")
	press("cancel")
	wait("draft-continue")
	press("draft-continue")
	wait("staged-count")
	if phone {
		a.Back()
	} else {
		a.Key("escape")
	}
	press("draft-keep")
	wait("draft-resume-0")
	if a.Exists("id:item-1") {
		t.Fatal("draft was saved as an ordinary task")
	}
	press("draft-resume-0")
	wait("staged-count")
	scroll("staged-review")
	a.WaitFor("id:split-edit-T2 >> text:生成采购清单", 2*time.Second)
	press("split-back")
	press("save")
	wait("save-with-tasks")
	a.Screenshot(fmt.Sprintf("staged-save-%d", width))
	press("save-with-tasks")
	wait("item-1")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:draft-resume-0") })
	press("new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "新增成品库位查询")
	press("save-next")
	wait("paste")
	wait("text")
	a.Type("id:text", "下一条草稿")
	press("cancel")
	press("draft-discard")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	wait("item-4")
	if a.Exists("id:item-5") {
		t.Fatal("discarded request was saved")
	}
}

// Verify list position after leaving a scrolled detail via Android back,
// and make the parent-only branch explicit before abandoning all candidates.
func TestDraftListPositionAndParentOnly(t *testing.T) {
	a := nsgotest.Start(t, App, nsgotest.Size(320, 780), nsgotest.Environment(core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en-US"}))
	press := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second); a.Press("id:" + id) }
	press("new")
	expandNew(a)
	a.WaitFor("id:text", 2*time.Second)
	a.Type("id:text", "Receive orders;Audit orders;Export orders;Mark invoices;Import tickets;Sort returns;Display pricing;Load batches;Match serials;Check shelf life;Print labels;Check tracking")
	a.ScrollIntoView("id:open-split")
	press("open-split")
	press("split-local")
	a.WaitFor("id:split-edit-T10", 2*time.Second)
	a.ScrollIntoView("id:split-edit-T10")
	before := a.Find("id:split-scroll").Offset.Y
	if before <= 0 {
		t.Fatal("candidate list did not scroll")
	}
	press("split-edit-T10")
	a.WaitFor("id:split-detail", 2*time.Second)
	title := a.Find("id:split-title").Bounds()
	if title.Origin.Y < 0 || title.Origin.Y+title.Size.Height > 390 {
		t.Fatalf("candidate title below the fold: %+v", title)
	}
	a.Back()
	a.WaitFor("id:split-scroll", 2*time.Second)
	a.WaitUntil(2*time.Second, func() bool { delta := a.Find("id:split-scroll").Offset.Y - before; return delta >= -1 && delta <= 1 })
	press("split-back")
	press("save")
	press("save-back")
	a.WaitFor("id:staged-count", 2*time.Second)
	press("save")
	press("save-parent")
	a.WaitFor("id:item-1", 2*time.Second)
	if a.Exists("id:item-2") {
		t.Fatal("saved a child despite parent-only choice")
	}
}

// Re-stashing an older entry must update just that entry. Discarding it
// must leave the more recent request untouched and still recoverable.
func TestDraftIsolation(t *testing.T) {
	a := nsgotest.Start(t, App, nsgotest.Size(320, 780), nsgotest.Environment(core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	for _, text := range []string{"核对发货凭证", "打印收货单"} {
		press("new")
		expandNew(a)
		wait("text")
		a.Type("id:text", text)
		press("cancel")
		press("draft-keep")
		wait("draft-resume-0")
	}
	press("draft-more")
	press("draft-resume-1")
	a.WaitFor("id:editor-dialog >> text:核对发货凭证", 2*time.Second)
	a.Clear("id:text")
	a.Type("id:text", "复核发货凭证")
	press("cancel")
	press("draft-keep")
	a.WaitFor("text:复核发货凭证", 2*time.Second)
	press("draft-resume-1")
	a.WaitFor("id:editor-dialog >> text:复核发货凭证", 2*time.Second)
	press("cancel")
	press("draft-discard")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:draft-more") && !a.Exists("id:editor-dialog") })
	press("draft-resume-0")
	a.WaitFor("id:editor-dialog >> text:打印收货单", 2*time.Second)
	press("save")
	a.WaitFor("id:item-1 >> text:打印收货单", 3*time.Second)
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:draft-resume-0") })
}

// A draft can only replace the exact version of the task it started from.
func TestDraftConflict(t *testing.T) {
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 780), nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	enter := func(value string) { t.Helper(); wait("text"); a.Clear("id:text"); a.Type("id:text", value) }
	press("new")
	expandNew(a)
	enter("原始需求")
	press("save")
	wait("item-1")
	press("assign")
	enter("待评审修订")
	press("cancel")
	press("draft-keep")
	wait("draft-resume-0")
	press("draft-resume-0")
	wait("text")
	if a.Exists("id:save-next") {
		t.Fatal("unchanged original was treated as stale")
	}
	press("cancel")
	press("draft-keep")
	wait("draft-resume-0")
	press("assign")
	enter("已上线修订")
	press("save")
	a.WaitFor("id:item-1 >> text:已上线修订", 3*time.Second)
	press("draft-resume-0")
	wait("save-next")
	press("save")
	a.WaitFor("id:item-2 >> text:待评审修订", 3*time.Second)
	a.WaitFor("id:item-1 >> text:已上线修订", 3*time.Second)
}
