package main

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Check the rendered bounds as well as the behavior. An action can be
// reachable by test ID while still being too small or off screen.
func TestCompactActionLayout(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", Dark: true}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 760), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	wait("new")
	a.Resize(320, 760)
	wait("tab-bar")
	a.Settle()
	pair := func(left, right string, equal bool) {
		t.Helper()
		wait(left)
		wait(right)
		a.Settle()
		l, r := a.Find("id:"+left).WindowFrame(), a.Find("id:"+right).WindowFrame()
		t.Logf("%s %+v %s %+v", left, l, right, r)
		gap := r.Origin.X - l.Origin.X - l.Size.Width
		ratio := l.Size.Width / (l.Size.Width + r.Size.Width)
		want := core.Points(0.35)
		if equal {
			want = 0.50
		}
		if !equal && (l.Origin.X < 15 || l.Origin.X > 17 || r.Origin.X+r.Size.Width < 303 || r.Origin.X+r.Size.Width > 305) {
			t.Fatal("expected 16-point side insets")
		}
		if gap < 11 || gap > 13 || l.Origin.X < 0 || r.Origin.X+r.Size.Width > 321 || l.Size.Height < 47 || r.Size.Height < 47 || l.Origin.Y != r.Origin.Y || ratio < want-0.01 || ratio > want+0.01 {
			t.Fatalf("unexpected action layout, ratio %.3f gap %.2f", ratio, gap)
		}
	}
	top := func(left, right string) {
		t.Helper()
		wait(left)
		wait(right)
		a.Settle()
		l, r := a.Find("id:"+left).WindowFrame(), a.Find("id:"+right).WindowFrame()
		if l.Origin.X > 24 || r.Origin.X+r.Size.Width < 295 || l.Origin.Y > 75 || r.Origin.Y > 75 || l.Size.Height < 43 || r.Size.Height < 43 {
			t.Fatalf("expected top navigation %s %+v %s %+v", left, l, right, r)
		}
	}
	press("new")
	pair("editor-expand", "save", false)
	a.Screenshot("actions-create")
	press("editor-expand")
	top("cancel", "save")
	a.Screenshot("actions-editor")
	footer := a.Find("id:save-next").WindowFrame()
	if footer.Size.Width < 287 || footer.Size.Height < 47 {
		t.Fatalf("save-next should span the window: %+v", footer)
	}
	a.Type("id:text", "Invoice")
	press("cancel")
	wait("draft-continue")
	a.Settle()
	end := core.Points(0)
	for _, id := range []string{"draft-keep", "draft-continue", "draft-discard"} {
		b := a.Find("id:" + id).WindowFrame()
		if b.Origin.Y < end || b.Size.Height < 47 || b.Size.Width < 230 {
			t.Fatalf("%s not stacked: %+v", id, b)
		}
		end = b.Origin.Y + b.Size.Height
	}
	a.Screenshot("actions-draft")
	press("draft-discard")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	press("settings")
	press("open-ai")
	top("ai-back", "ai-save")
	if a.Exists("id:ai-cancel") {
		t.Fatal("duplicate cancel in AI settings")
	}
	press("ai-back")
	press("close-settings")
	press("manage-projects")
	top("close-directory", "directory-save")
	a.Type("id:directory-name", "Delivery")
	press("directory-save")
	press("remove-Delivery")
	pair("cancel-remove", "confirm-remove", true)
	box := a.Find("id:directory-remove").WindowFrame()
	if y := box.Origin.Y + box.Size.Height/2; y < 379 || y > 381 {
		t.Fatalf("delete confirmation is not centered: %+v", box)
	}
	a.Screenshot("actions-confirm")
	press("cancel-remove")
	wait("rename-Delivery")
	press("remove-Delivery")
	press("confirm-remove")
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:rename-Delivery") })
	press("close-directory")
	wait("quick-text")
	a.Type("id:quick-text", "Shipment")
	a.Settle()
	a.Screenshot("actions-quick")
	press("quick-save")
	wait("item-1")
	press("pool-filters")
	pair("filters-reset", "filters-results", false)
	press("filters-results")
	press("pool-multi")
	pair("pool-all", "pool-batch", false)
	press("pool-all")
	press("pool-batch")
	wait("direct-apply")
	a.Settle()
	b := a.Find("id:direct-apply").WindowFrame()
	if a.Exists("id:direct-cancel") || b.Origin.X < 15 || b.Origin.X > 17 || b.Size.Width < 287 || b.Size.Height < 47 {
		t.Fatalf("expected full-width assignment: %+v", b)
	}
	a.Type("id:direct-owner", "Riley")
	a.Screenshot("actions-assign")
	if a.Exists("id:assignment-panel-close") {
		t.Fatal("redundant close button")
	}
	a.Key("escape")
	pair("action-keep", "action-discard-confirm", true)
	press("action-keep")
	press("direct-apply")
	a.WaitFor("text:Tasks updated · 1", 3*time.Second)
}
