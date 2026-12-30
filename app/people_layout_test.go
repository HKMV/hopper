package main

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestPeopleLayoutPhone(t *testing.T)   { checkPeopleLayout(t, 320, 640) }
func TestPeopleLayoutTablet(t *testing.T)  { checkPeopleLayout(t, 768, 900) }
func TestPeopleLayoutDesktop(t *testing.T) { checkPeopleLayout(t, 1380, 820) }

func checkPeopleLayout(t *testing.T, width, height core.Points) {
	t.Helper()
	monday := planner.Monday(time.Now())
	raw, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{
		"Tasks":  []planner.Task{{ID: 1, Text: "跨日订单跟踪", Plan: monday, Created: monday, Owner: "林川", Days: 2}},
		"People": []string{"林川", "李青"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	if width == 768 {
		env.Idiom = core.IdiomTablet
		env.Locale = "en"
	}
	if width > 900 {
		env = core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	}
	a := nsgotest.Start(t, App, nsgotest.Size(width, height), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(raw), "hopper.views.peopleWidth": "350"}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("new")
	a.Resize(width, height)
	press("nav-2")
	wait("person-detail-0")
	a.Settle()
	for _, id := range []string{"manage-people", "people-sort", "person-detail-0", "person-assign-0", "people-capacity-rules"} {
		f := a.Find("id:" + id).WindowFrame()
		t.Logf("%s %+v", id, f)
		if f.Origin.X < -1 || f.Origin.X+f.Size.Width > width+1 || f.Size.Height < 43 || f.Size.Width < 43 || f.Origin.Y+f.Size.Height > height {
			t.Fatalf("%s out of bounds or too small %+v", id, f)
		}
	}
	if width == 320 && a.Find("id:person-detail-0").WindowFrame().Origin.Y > 378 {
		t.Fatal("too much vertical space before first person")
	}
	if width >= 768 {
		wait("people-inspector")
		left, right := a.Find("id:people-list").WindowFrame(), a.Find("id:people-inspector").WindowFrame()
		t.Logf("people columns %+v %+v", left, right)
		if left.Origin.X+left.Size.Width > right.Origin.X+1 || right.Size.Width < 315 || right.Origin.X+right.Size.Width > width+1 || left.Size.Height < 90 || right.Size.Height < 44 {
			t.Fatal("person inspector does not fit")
		}
		if width > 900 && (left.Size.Width < 349 || left.Size.Width > 351) {
			t.Fatalf("stored list width ignored %+v", left)
		}
	}
	a.Screenshot(fmt.Sprintf("people-layout-%.0f", width))
	press("people-capacity-rules")
	press("people-capacity-rules")
	if width >= 768 {
		wait("item-1")
		press("person-detail-0")
		a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-1") })
	}
	press("person-detail-1")
	wait("item-1")
	if width >= 768 {
		wait("people-inspector")
		wait("person-detail-0")
	}
	press("people-view-matrix")
	press("matrix-0-1")
	wait("matrix-item-1")
	a.Settle()
	if width > 900 {
		wait("matrix-inspector")
		left, right := a.Find("id:matrix-grid").WindowFrame(), a.Find("id:matrix-detail").WindowFrame()
		t.Logf("matrix columns %+v %+v", left, right)
		if left.Origin.X+left.Size.Width > right.Origin.X+1 || right.Size.Width < 284 || right.Origin.X+right.Size.Width > width+1 || left.Size.Height < 120 || right.Size.Height < 100 {
			t.Fatal("matrix inspector does not fit")
		}
		if nsgotest.Target() == "" {
			a.Resize(768, 820)
			a.Settle()
			wait("matrix-item-1")
			if a.Exists("id:matrix-inspector") {
				t.Fatal("matrix should show inline detail on portrait tablet")
			}
			a.Resize(width, height)
			a.Settle()
			wait("matrix-inspector")
		}
	}
	a.Screenshot(fmt.Sprintf("people-matrix-%.0f", width))
	press("matrix-close")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:matrix-detail") })
}
