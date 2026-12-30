package main

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestReportPreview(t *testing.T)      { checkReportPreview(t, 1180) }
func TestReportPreviewPhone(t *testing.T) { checkReportPreview(t, 320) }

func checkReportPreview(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	titles := []string{"Weekly report", "Monthly report", "Annual report"}
	if width < 820 {
		env.OS, env.Idiom, env.Locale = core.OSAndroid, core.IdiomPhone, "zh-CN"
		titles = []string{"周报", "月报", "年报"}
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	check := func(ids ...string) {
		t.Helper()
		for _, id := range ids {
			box := a.Find("id:report-preview-" + id).WindowFrame()
			if box.Size.Width <= 0 || box.Size.Height <= 0 || box.Origin.X < -1 || box.Origin.Y < -1 || box.Origin.X+box.Size.Width > core.Points(width+1) || box.Origin.Y+box.Size.Height > 781 {
				t.Fatalf("%s outside dialog, width %d: %+v", id, width, box)
			}
		}
	}
	clipboard := func(want string) {
		t.Helper()
		if nsgotest.Target() == "" {
			a.WaitUntil(time.Second, func() bool { return a.Clipboard == want })
		}
	}
	wait("new")
	a.Resize(core.Points(width), 780)
	press("new")
	wait("text")
	a.Type("id:text", "Batch filter")
	a.Type("id:owner", "Owner")
	a.Type("id:days", "1.5")
	scroll("this-week")
	press("save")
	scroll("item-1")
	scroll("toggle")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	selectSection(a, 3)
	wait("report-1")
	a.Settle()
	const original = "Owner：\n\n1. Batch filter/1.5\n\n"
	for span, title := range titles {
		scroll(fmt.Sprintf("span-%d", span))
		a.Settle()
		scroll("report-preview")
		wait("report-preview-text")
		check("text", "copy", "edit", "close")
		heading := a.Find("id:report-paper-title").WindowFrame()
		stats := a.Find("id:report-paper-stats").WindowFrame()
		group := a.Find("id:report-paper-group-0").WindowFrame()
		if heading.Origin.Y+heading.Size.Height > stats.Origin.Y || stats.Origin.Y+stats.Size.Height > group.Origin.Y {
			t.Fatal("report title, statistics and owner must occupy separate rows")
		}
		press("report-preview-copy")
		if nsgotest.Target() == "" {
			a.WaitUntil(time.Second, func() bool {
				return strings.HasPrefix(a.Clipboard, title+" · ") && strings.HasSuffix(a.Clipboard, strings.TrimSpace(original))
			})
		}
		if span == 0 {
			a.Screenshot(fmt.Sprintf("report-preview-%d", width))
		}
		press("report-preview-edit")
		wait("report-preview-input")
		a.Clear("id:report-preview-input")
		custom := title + " · Final"
		a.Type("id:report-preview-input", custom)
		wait("report-preview-reset")
		check("input", "edit", "copy", "reset")
		if span == 0 {
			a.Screenshot(fmt.Sprintf("report-edit-%d", width))
		}
		if span == 0 && width == 1180 && nsgotest.Target() == "" {
			// The modal owns the keyboard while editing. Ctrl+N must not stack an editor over it.
			a.Key("mod+n")
			a.Settle()
			if a.Exists("id:editor-dialog") || !a.Exists("id:report-preview-input") {
				t.Fatal("Ctrl+N escaped the active report editor")
			}
			press("report-preview-copy")
			clipboard(custom)
		}
		press("report-preview-close")
		scroll("copy")
		clipboard(original)
	}
	// Remount the report, then revisit each period to verify its own saved draft.
	selectSection(a, 0)
	wait("quick-text")
	selectSection(a, 3)
	wait("report-1")
	for span, title := range titles {
		scroll(fmt.Sprintf("span-%d", span))
		a.Settle()
		scroll("report-preview")
		wait("report-preview-reset")
		press("report-preview-reset")
		scroll("report-preview-cancel")
		press("report-preview-copy")
		clipboard(title + " · Final")
		press("report-preview-reset")
		scroll("report-preview-confirm")
		wait("report-preview-text")
		if a.Exists("id:report-preview-reset") {
			t.Fatal("draft survived confirmed reset")
		}
		press("report-preview-copy")
		if nsgotest.Target() == "" {
			a.WaitUntil(time.Second, func() bool {
				return strings.HasPrefix(a.Clipboard, title+" · ") && strings.HasSuffix(a.Clipboard, strings.TrimSpace(original))
			})
		}
		if width < 820 {
			a.Back()
		} else {
			a.Key("escape")
		}
		a.WaitUntil(time.Second, func() bool { return !a.Exists("id:report-preview-dialog") })
	}
	// Reopening the last completed task must not strand a draft in an empty period.
	scroll("report-preview")
	press("report-preview-edit")
	wait("report-preview-input")
	a.Clear("id:report-preview-input")
	a.Type("id:report-preview-input", "Keep these notes")
	press("report-preview-close")
	scroll("report-1")
	scroll("toggle")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	selectSection(a, 3)
	scroll("span-2")
	a.Settle()
	if a.Exists("id:copy") {
		t.Fatal("empty period still offers task export")
	}
	scroll("report-preview")
	press("report-preview-copy")
	clipboard("Keep these notes")
	press("report-preview-reset")
	scroll("report-preview-confirm")
	press("report-preview-close")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:report-preview") })
}
