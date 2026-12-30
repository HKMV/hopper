package main

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestStudioReader(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", Dark: true}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 720), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(320, 720)
	press("new")
	expandNew(a)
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

func TestEditorChoices(t *testing.T)          { runEditorChoices(t, 1180) }
func TestEditorChoicesPhone(t *testing.T)     { runEditorChoices(t, 320) }
func TestEditorChoicesPortrait(t *testing.T)  { runEditorChoices(t, 768) }
func TestEditorChoicesLandscape(t *testing.T) { runEditorChoices(t, 1024) }

func runEditorChoices(t *testing.T, w core.Points) {
	t.Helper()
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "zh-CN"}
	if w == 320 {
		env.Idiom = core.IdiomPhone
	}
	if w == 1180 {
		env.OS = core.OSWindows
		env.Idiom = core.IdiomDesktop
	}
	a := nsgotest.Start(t, App, nsgotest.Size(w, 720), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(w, 720)
	press("new")
	expandNew(a)
	a.Type("id:text", "First line\nOrder")
	a.Type("id:headline", "Custom title")
	a.Type("id:owner", "Ana")
	a.Type("id:days", "380")
	scroll("this-week")
	a.ScrollIntoView("id:text")
	press("save")
	wait("invalid-days")
	a.WaitUntil(2*time.Second, func() bool { f := a.Find("id:days").WindowFrame(); return f.Origin.Y > 40 && f.Origin.Y < 620 })
	if delta := a.Find("id:days").WindowFrame().Origin.Y - a.Find("id:owner").WindowFrame().Origin.Y; delta > 1 || delta < -1 {
		t.Fatalf("days and owner misaligned: %v", delta)
	}
	a.Screenshot(fmt.Sprintf("editor-invalid-%v", w))
	scroll("effort-2")
	if a.Exists("id:invalid-days") {
		t.Fatal("effort shortcut left invalid state")
	}
	press("save")
	wait("item-1")
	a.WaitFor("id:item-1 >> text:Custom title", time.Second)
	press("new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "Another")
	scroll("choose-owner")
	wait("availability-Ana")
	a.WaitFor("id:availability-Ana >> text:本周 · 可分配 3 天", time.Second)
	a.WaitFor("id:availability-Ana >> text:下周 · 可分配 5 天", time.Second)
	a.Screenshot(fmt.Sprintf("editor-availability-%v", w))
	press("option-Ana")
	wait("clear-owner")
}
