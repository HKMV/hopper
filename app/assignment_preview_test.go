package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestAssignmentLoadPhone(t *testing.T) {
	day := planner.Day(time.Now())
	seed, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{
		"Tasks": []planner.Task{
			{ID: 1, Text: "订单发货", Created: day, Days: 2},
			{ID: 2, Text: "月度盘点", Created: day, Owner: "林川", Plan: planner.Monday(day), Days: 4},
		},
		"People": []string{"林川", "苏晓"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 640), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(seed)}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("direct-1")
	a.Resize(320, 640)
	press("direct-1")
	press("direct-owner-林川")
	a.ScrollIntoView("id:direct-week")
	press("direct-week")
	a.WaitFor("text:林川 分派后超出 1 天", time.Second)
	wait("direct-slot-0")
	wait("direct-slot-1")
	for _, id := range []string{"direct-warning", "direct-apply"} {
		f := a.Find("id:" + id).WindowFrame()
		if f.Origin.X < 0 || f.Origin.X+f.Size.Width > 321 || f.Origin.Y < 24 || f.Origin.Y+f.Size.Height > 640 || !a.Enabled("id:direct-apply") {
			t.Fatalf("%s not visible or override disabled: %+v", id, f)
		}
	}
	a.ScrollIntoView("id:direct-load-0")
	a.Screenshot("assign-overload-320")
	for _, id := range []string{"direct-days", "direct-effort-0.5", "direct-effort-1", "direct-effort-2"} {
		f := a.Find("id:" + id).WindowFrame()
		if f.Origin.X < 0 || f.Origin.X+f.Size.Width > 321 || f.Size.Height < 44 || f.Size.Width < 44 {
			t.Fatalf("invalid effort control %s: %+v", id, f)
		}
	}
	press("direct-effort-0.5")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:direct-warning") && a.Exists("id:direct-load-0") })
	a.Clear("id:direct-days")
	a.Type("id:direct-days", "2")
	wait("direct-warning")
	a.ScrollIntoView("id:direct-slot-1")
	press("direct-slot-1")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:direct-warning") && a.Exists("id:direct-load-0") })
	press("direct-apply")
	a.WaitFor("text:已更新 1 项", 3*time.Second)
}

func TestAssignmentBatchReview(t *testing.T) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	day := planner.Day(time.Now())
	seed, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{"Tasks": []planner.Task{
		{ID: 1, Text: "Apple", Created: day, Days: 1},
		{ID: 2, Text: "Orange", Created: day, Days: 2},
	}}})
	if err != nil {
		t.Fatal(err)
	}
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 800), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(seed)}))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("item-2")
	a.Resize(1180, 800)
	press("pool-multi")
	press("pool-all")
	a.Type("id:pool-search", "Apple")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:item-2") })
	press("pool-batch")
	wait("direct-hidden")
	press("direct-review")
	wait("direct-item-1")
	wait("direct-item-2")
	a.Type("id:direct-owner", "Lee")
	a.WaitFor("id:direct-item-2 >> text:Unassigned → Lee · Schedule later · 2d", time.Second)
	press("direct-review")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:direct-item-2") })
}
