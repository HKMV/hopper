package workflow

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func startReviewWorkspace(t *testing.T, root uitest.View, width, height core.Points) (*nsgotest.App, func(string)) {
	t.Helper()
	now := planner.Day(time.Now())
	data, err := json.Marshal(map[string]any{"Version": 3, "Value": map[string]any{"People": []string{"林川", "苏晓"}, "Projects": []string{"销售"}, "Tasks": []planner.Task{
		{ID: 1, Created: now, Text: "订单导出\n包含冷链校验码", Days: 2, Project: "销售", Module: "订单"},
		{ID: 2, Created: now, Text: "库存报表", Owner: "林川", Plan: planner.Monday(now), Days: 4, Design: `{"ui":{"body":"圆角菜单"}}`},
		{ID: 3, Created: now, Text: "收件地址", Days: 1},
	}}})
	if err != nil {
		t.Fatal(err)
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	if width >= 720 {
		env.Idiom = core.IdiomTablet
	}
	if width >= 1100 {
		env.OS = core.OSWindows
		env.Idiom = core.IdiomDesktop
	}
	a := nsgotest.Start(t, root, nsgotest.Size(width, height), nsgotest.Environment(env), nsgotest.Storage(map[string]string{"hopper.tasks": string(data)}))
	a.WaitFor("id:quick-text", 3*time.Second)
	a.Resize(width, height)
	a.Settle()
	return a, uitest.ByID(t, a, 3*time.Second).PressAndSettle
}

func RequestSearchAndPickerReturn(t *testing.T, root uitest.View) {
	a, press := startReviewWorkspace(t, root, 320, 780)
	a.Type("id:pool-search", "圆角菜单")
	press("search-everywhere")
	a.WaitFor("id:match-2", time.Second)
	press("search-everywhere")
	press("clear-search")
	a.Type("id:pool-search", "冷链校验码")
	a.WaitFor("id:match-1", time.Second)
	press("pool-multi")
	press("pool-all")
	a.WaitFor("text:已选 1 项，当前可见 1 项", time.Second)
	press("nav-2")
	press("people-view-matrix")
	press("matrix-0-1")
	a.ScrollIntoView("id:matrix-assign")
	press("matrix-assign")
	press("pool-handoff-cancel")
	a.WaitFor("id:matrix-detail", 3*time.Second)
	press("nav-0")
	a.WaitFor("text:已选 1 项，当前可见 1 项", time.Second)
	a.WaitFor("id:match-1", time.Second)
	if a.Exists("id:item-3") || a.Find("id:pool-search").Text != "冷链校验码" {
		t.Fatal("picker discarded search")
	}
	a.Screenshot("search-picker-return")
}

func WorkspaceFinderAndInlineEdit(t *testing.T, root uitest.View) {
	a, press := startReviewWorkspace(t, root, 1180, 800)
	if nsgotest.Target() == "" {
		a.Key("mod+k")
	} else {
		press("open-finder")
	}
	a.WaitFor("id:finder-query", time.Second)
	a.Type("id:finder-query", "冷链校验码")
	press("finder-task-1")
	a.WaitFor("id:editor-dialog", time.Second)
	press("cancel")
	press("original-edit")
	a.Clear("id:original-input")
	a.Type("id:original-input", "订单明细\n发运单据")
	press("nav-1")
	press("action-keep")
	press("original-save")
	a.WaitFor("id:original-edit", 3*time.Second)
	a.Type("id:pool-search", "发运单据")
	a.WaitFor("id:match-1", time.Second)
	press("open-finder")
	a.Type("id:finder-query", "深色")
	press("finder-appearance")
	a.WaitFor("id:mode-dark", time.Second)
	press("mode-dark")
	press("settings-clear")
	if a.Find("id:settings-search").Text != "" {
		t.Fatal("settings query did not clear")
	}
	a.Type("id:settings-search", "API Key")
	press("open-ai")
	a.WaitFor("id:ai-key", time.Second)
	if !a.Exists("id:settings-search") || !a.Exists("id:open-ai") {
		t.Fatal("AI configuration replaced settings navigation")
	}
	a.Screenshot("settings-ai-inline")
	a.Type("id:ai-endpoint", "https://example.invalid/v1")
	press("settings-clear")
	if a.Find("id:settings-search").Text != "" {
		t.Fatal("settings query did not clear")
	}
	press("settings-appearance")
	press("action-keep")
	a.WaitFor("text:https://example.invalid/v1", time.Second)
	press("settings-interaction")
	press("action-discard-confirm")
	a.WaitFor("id:interaction-options", time.Second)
}

func TabletTimelineAndSettingsLookup(t *testing.T, root uitest.View) {
	a, press := startReviewWorkspace(t, root, 768, 900)
	a.WaitFor("id:original-edit", time.Second)
	press("nav-2")
	a.WaitFor("id:person-detail-0", time.Second)
	timeline := a.Find("id:timeline").WindowFrame()
	first := a.Find("id:person-detail-0").WindowFrame()
	t.Logf("timeline %+v person %+v", timeline, first)
	if timeline.Size.Height > 80 || first.Origin.Y >= 400 {
		t.Fatal("tablet still stacks controls")
	}
	a.Screenshot("tablet-people-compact")
	press("settings")
	a.Type("id:settings-search", "密码")
	press("settings-dataTab")
	a.WaitFor("id:backup-password", time.Second)
	press("settings-back")
	a.WaitFor("id:settings-search", time.Second)
	if a.Find("id:settings-search").Text != "密码" {
		t.Fatal("lost settings query")
	}
	press("settings-clear")
	if a.Find("id:settings-search").Text != "" {
		t.Fatal("settings query did not clear")
	}
	a.Type("id:settings-search", "无此选项xyz")
	a.WaitFor("text:没有匹配的设置项", time.Second)
}

func PickerNewAndFilterUndo(t *testing.T, root uitest.View) {
	a, press := startReviewWorkspace(t, root, 320, 780)
	press("nav-2")
	press("people-view-matrix")
	press("matrix-0-1")
	a.ScrollIntoView("id:matrix-assign")
	press("matrix-assign")
	press("pool-handoff-new")
	a.WaitFor("id:text", time.Second)
	a.WaitFor("id:owner", time.Second)
	if got := a.Find("id:owner").Text; got != "林川" {
		t.Fatalf("owner not carried from matrix: %s", got)
	}
	a.Type("id:text", "新增排期任务")
	press("save")
	a.WaitFor("id:matrix-item-4", 3*time.Second)
	press("nav-0")
	press("direct-1")
	press("direct-owner-林川")
	press("direct-apply")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:direct-apply") && !a.Exists("id:item-1") })
	press("nav-1")
	press("nav-0")
	press("pool-filters")
	press("undo-assignment")
	a.WaitFor("id:item-1", 3*time.Second)
	press("pool-filters")
	if a.Exists("id:undo-assignment") {
		t.Fatal("undo should be consumed")
	}
}
