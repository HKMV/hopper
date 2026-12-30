package main

import (
	"fmt"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestStudioHistory(t *testing.T)      { runStudioHistory(t, 1180) }
func TestStudioHistoryPhone(t *testing.T) { runStudioHistory(t, 320) }

func runStudioHistory(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	if width == 320 {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomPhone
		env.Locale = "en"
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	a.WaitFor("id:new", 3*time.Second)
	a.Resize(core.Points(width), 780)
	press := func(id string) {
		t.Helper()
		a.WaitFor("id:"+id, 2*time.Second)
		switch id {
		case "studio-confirm", "studio-restore-apply", "studio-restore-cancel":
			if width >= 820 {
				a.ScrollIntoView("id:" + id)
			}
		case "studio-history", "studio-undo", "studio-A-1", "studio-B-2":
			a.ScrollIntoView("id:" + id)
		}
		a.Press("id:" + id)
	}
	edit := func(body string) {
		t.Helper()
		a.WaitFor("id:studio-body", time.Second)
		a.Clear("id:studio-body")
		a.Type("id:studio-body", body)
		press("studio-confirm")
	}
	fits := func(ids ...string) {
		t.Helper()
		for _, id := range ids {
			box := a.Find("id:" + id).Bounds()
			if box.Origin.X < 0 || box.Origin.X+box.Size.Width > core.Points(width)+1 || box.Size.Width <= 0 {
				t.Fatalf("%s exceeds %d: %+v", id, width, box)
			}
		}
	}
	press("new")
	expandNew(a)
	a.WaitFor("id:text", time.Second)
	a.Type("id:text", "Check order")
	press("open-studio")
	edit("R1 Original")
	fits("studio-next", "studio-plan", "studio-split", "studio-ui", "studio-history")
	press("studio-next")
	edit("R1 SQL")
	press("studio-plan")
	press("advice-back")
	a.WaitFor("text:R1 SQL", time.Second)
	press("studio-split")
	press("split-back")
	a.WaitFor("text:R1 SQL", time.Second)
	press("studio-requirements")
	edit("R1 Revision")
	edit("R1 Final")
	review := "需复核"
	if width == 320 {
		review = "Review"
	}
	a.WaitFor("id:studio-technical >> text:"+review, time.Second)
	a.Screenshot(fmt.Sprintf("flow-%d", width))
	press("studio-next")
	a.WaitFor("text:R1 SQL", time.Second)
	if a.Exists("id:studio-split") {
		t.Fatal("outdated design can still be split")
	}
	press("studio-requirements")
	press("studio-history")
	a.WaitFor("text:v2 → v3", time.Second)
	press("studio-A-1")
	a.WaitFor("text:v1 → v3", time.Second)
	press("studio-B-2")
	a.WaitFor("text:v1 → v2", time.Second)
	a.WaitFor("id:studio-diff-body-remove-0", time.Second)
	a.WaitFor("id:studio-diff-body-add-1", time.Second)
	fits("studio-A-1", "studio-B-1", "studio-restore-1", "studio-restore-2", "studio-history-back")
	a.Screenshot(fmt.Sprintf("versions-%d", width))
	press("studio-restore-1")
	press("studio-restore-cancel")
	press("studio-history-back")
	a.WaitFor("text:R1 Final", time.Second)
	a.Clear("id:studio-body")
	a.Type("id:studio-body", "R1 Unfinished")
	press("studio-history")
	press("studio-A-1")
	press("studio-restore-1")
	press("studio-restore-apply")
	a.WaitFor("text:R1 Original", time.Second)
	if a.Exists("id:studio-split") {
		t.Fatal("restoring bypassed review")
	}
	press("studio-undo")
	a.WaitFor("text:R1 Unfinished", time.Second)
	press("studio-history")
	press("studio-A-1")
	press("studio-restore-1")
	press("studio-restore-apply")
	press("studio-confirm")
	press("studio-save")
	press("item-1")
	if width > 320 {
		press("assign")
	}
	press("open-studio")
	a.WaitFor("text:R1 Original", time.Second)
	press("studio-history")
	a.WaitFor("text:v3 → v4", time.Second)
	for i := 1; i <= 4; i++ {
		a.WaitFor(fmt.Sprintf("id:studio-A-%d", i), time.Second)
	}
}
