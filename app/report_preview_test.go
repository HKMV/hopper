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
	closePreview := func() {
		t.Helper()
		if width < 820 && a.Exists("id:report-preview-input") {
			press("report-preview-close")
			wait("report-preview-text")
		}
		press("report-preview-close")
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:report-preview-dialog") })
	}
	wait("new")
	a.Resize(core.Points(width), 780)
	press("new")
	expandNew(a)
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
	if width >= 1180 {
		wait("report-inline")
		a.Screenshot("report-workspace")
		paper := a.Find("id:report-inline").WindowFrame()
		actions := a.Find("id:report-actions").WindowFrame()
		if paper.Size.Width < 360 || paper.Origin.X+paper.Size.Width > actions.Origin.X || actions.Origin.X+actions.Size.Width > core.Points(width) {
			t.Fatalf("report workspace panes overlap or overflow: %+v %+v", paper, actions)
		}
	} else if a.Exists("id:report-inline") {
		t.Fatal("compact report should not mount a second paper")
	}
	const original = "Owner：\n\n1. Batch filter/1.5\n\n"
	for span, title := range titles {
		scroll(fmt.Sprintf("span-%d", span))
		a.Settle()
		scroll("report-preview")
		wait("report-preview-text")
		check("text", "copy", "edit", "close")
		if width < 820 && nsgotest.Target() == "" {
			box := a.Find("id:report-preview-dialog").WindowFrame()
			if box.Origin.X != 0 || box.Origin.Y != 0 || box.Size.Width != core.Points(width) || box.Size.Height != 780 {
				t.Fatalf("compact preview should cover the entire window: %+v", box)
			}
		}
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
		if span == 0 && width >= 820 && nsgotest.Target() == "" {
			for _, w := range []core.Points{768, core.Points(width)} {
				a.Resize(w, 780)
				a.WaitFor("id:report-preview-dialog >> text:"+custom, time.Second)
			}
		}
		check("input", "edit", "copy", "reset")
		if span == 0 {
			a.Screenshot(fmt.Sprintf("report-edit-%d", width))
		}
		if span == 0 && width < 820 && nsgotest.Target() == "" {
			typing := env
			typing.SafeArea = core.Edges{Top: 32, Bottom: 22, Left: 8, Right: 8}
			// Android normally places the whole modal below the status bar. A full-screen
			// preview must apply the inset once, both with and without the keyboard.
			for _, keyboard := range []core.Points{0, 310, 440} {
				typing.KeyboardHeight = keyboard
				a.SetEnvironment(typing)
				a.Settle()
				if box := a.Find("id:report-preview-dialog").WindowFrame(); box.Origin.Y != 0 || box.Size.Height != 780 {
					t.Fatalf("status bar displaced the full-screen report: %+v", box)
				}
				bottom := 780 - max(typing.SafeArea.Bottom, keyboard)
				for _, key := range []string{"close", "input", "edit", "copy"} {
					box := a.Find("id:report-preview-" + key).WindowFrame()
					if box.Origin.Y < typing.SafeArea.Top || box.Origin.X < typing.SafeArea.Left || box.Origin.X+box.Size.Width > core.Points(width)-typing.SafeArea.Right || box.Origin.Y+box.Size.Height > bottom || box.Size.Height < 32 {
						t.Fatalf("%s obscured by keyboard (%v) or system insets: %+v", key, keyboard, box)
					}
				}
			}
			a.SetEnvironment(env)
			a.Settle()
			press("report-preview-reset")
			wait("report-preview-confirm")
			a.Back()
			a.WaitUntil(time.Second, func() bool { return !a.Exists("id:report-preview-confirm") })
			wait("report-preview-input")
			a.Back()
			wait("report-preview-text")
			press("report-preview-copy")
			clipboard(custom)
		}
		if span == 0 && width == 1180 && nsgotest.Target() == "" {
			// The modal owns the keyboard while editing. Global shortcuts must not stack another dialog over it.
			a.Key("mod+n")
			a.Key("mod+,")
			a.Settle()
			if a.Exists("id:editor-dialog") || a.Exists("id:settings-dialog") || !a.Exists("id:report-preview-input") {
				t.Fatal("a global shortcut escaped the active report editor")
			}
			press("report-preview-copy")
			clipboard(custom)
		}
		closePreview()
		if span == 0 && width == 1180 && nsgotest.Target() == "" {
			a.Key("mod+,")
			wait("settings-dialog")
			press("close-settings")
		}
		scroll("report-copy-final")
		clipboard(custom)
		scroll("copy")
		clipboard(original)
		if span == 0 {
			scroll("report-tools")
			for _, id := range []string{"report-group", "report-copy-final", "report-export-md", "report-export-xlsx"} {
				wait(id)
				r := a.Find("id:" + id).WindowFrame()
				if r.Origin.X < 0 || r.Origin.X+r.Size.Width > core.Points(width)+1 || r.Size.Width < 30 || width < 820 && r.Size.Height < 44 {
					t.Fatalf("report control %s: %+v", id, r)
				}
			}
			if width < 820 && nsgotest.Target() == "web" {
				scroll("report-export-xlsx")
				wait("report-export-status")
				a.WaitFor("text:已请求浏览器下载，请在下载列表中查看。", 3*time.Second)
			}
			scroll("report-tools")
		}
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
		press("report-preview-cancel")
		press("report-preview-copy")
		clipboard(title + " · Final")
		press("report-preview-reset")
		press("report-preview-confirm")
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
	closePreview()
	scroll("report-1")
	scroll("toggle")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	selectSection(a, 3)
	scroll("span-2")
	a.Settle()
	if a.Exists("id:copy") {
		t.Fatal("empty period still offers task export")
	}
	wait("report-change-summary")
	scroll("report-copy-final")
	wait("report-stale-dialog")
	a.Screenshot(fmt.Sprintf("report-stale-%d", width))
	if nsgotest.Target() == "" && a.Clipboard == "Keep these notes" {
		t.Fatal("old draft copied without consent")
	}
	press("report-stale-cancel")
	scroll("report-tools")
	for _, ext := range []string{"md", "xlsx"} {
		scroll("report-export-" + ext)
		press("report-stale-cancel")
		if a.Exists("id:report-export-status") {
			t.Fatal("cancelled export wrote a file")
		}
	}
	scroll("report-preview")
	press("report-review-changes")
	wait("report-delta")
	wait("report-approve")
	press("report-review-changes")
	press("report-preview-copy")
	press("report-stale-accept")
	clipboard("Keep these notes")
	press("report-review-changes")
	press("report-approve")
	press("report-stale-accept")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:report-review-changes") })
	press("report-preview-copy")
	if a.Exists("id:report-stale-dialog") {
		t.Fatal("reviewed draft still asks for confirmation")
	}
	clipboard("Keep these notes")
	press("report-preview-reset")
	press("report-preview-confirm")
	closePreview()
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:report-preview") })
}
