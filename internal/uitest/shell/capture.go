package shell

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/selection"
	"github.com/HKMV/hopper/internal/uitest"
	"github.com/HKMV/hopper/internal/workspace/capture"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func CaptureHotKey(t *testing.T, root uitest.View) {
	if nsgotest.Target() == "windows" {
		nativeCapture(t, root)
		return
	}
	if !selection.Available || nsgotest.Target() != "" {
		t.Skip("requires Windows headless hotkey events")
	}
	for _, scenario := range []string{"tray", "minimized", "settings", "finder", "retry", "cancel", "discard", "classification", "remembered", "enhanced", "details", "empty", "slowName", "slowRead", "draft", "manualRetry", "typing"} {
		t.Run(scenario, func(t *testing.T) {
			const text = "测试选区 123"
			var calls atomic.Int32
			release := make(chan struct{})
			unblock := sync.OnceFunc(func() { close(release) })
			defer unblock()
			waiting := make(chan struct{})
			returned := make(chan struct{})
			storage := map[string]string{closeKey: "tray", "hopper.updates.mode": "off"}
			if scenario == "remembered" {
				storage["hopper.capture.classification"] = `{"project":"交付","module":"已删除"}`
				storage["hopper.tasks"] = `{"Version":3,"Value":{"Projects":["交付"],"Modules":{"交付":["排期"]}}}`
			}
			if scenario == "enhanced" {
				storage["hopper.capture.copy"] = "on"
			}
			var win *core.Window
			a := nsgotest.StartApp(t, func(cx *core.Scope) {
				capture.Source.Provide(cx, capture.Provider{
					Foreground: func() uintptr { return 1 },
					ReadWithCopy: func(ctx context.Context, source uintptr) string {
						if scenario != "enhanced" || source != 1 || ctx.Err() != nil {
							return "unexpected copy"
						}
						return text
					},
					Read: func(uintptr) string {
						if scenario == "enhanced" {
							return ""
						}
						attempt := calls.Add(1)
						if attempt == 1 && (scenario == "empty" || scenario == "retry" || scenario == "manualRetry" || scenario == "typing") {
							return ""
						}
						if attempt == 1 && scenario == "slowRead" || attempt == 2 && scenario == "typing" {
							close(waiting)
							<-release
							close(returned)
							return "迟到的结果"
						}
						return text
					},
					Application: func(uintptr) string {
						if scenario == "slowName" {
							<-release
						}
						return "测试软件"
					},
				})
				cx.SetMainView(func(cx *core.Scope) core.Node { win = cx.CurrentWindow(); return root(cx) })
			}, nsgotest.Environment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}), nsgotest.Size(1180, 780), nsgotest.Storage(storage))
			c := uitest.ByID(t, a, 3*time.Second)
			c.Wait("settings")
			fire := func() { a.HotKey("Ctrl+Alt+H") }
			main := a.Surface("index:0")
			switch scenario {
			case "minimized":
				a.SetEnvironment(core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN", Minimized: true})
			case "finder":
				a.Key("mod+k")
				c.Wait("finder-query")
				a.Type("id:finder-query", "查找内容")
			case "settings":
				c.PressAndSettle("settings")
				c.Wait("settings-dialog")
			case "tray":
				a.Surface("index:0").Close()
				a.Settle()
				if win.Visible() {
					t.Fatal("test did not hide window")
				}
			case "draft":
				c.PressAndSettle("new")
				c.Wait("text")
				a.Type("id:text", "保留草稿")
			}
			commandCount := len(main.Window())
			checkMain := func() {
				t.Helper()
				if len(main.Window()) != commandCount || win.Visible() != (scenario != "tray") || main.Exists("id:capture-panel") {
					t.Fatalf("main window changed: %+v", main.Window())
				}
				if scenario == "draft" && main.Find("id:text").Text != "保留草稿" {
					t.Fatal("main editor draft lost")
				}
			}
			fire()
			a.WaitUntil(3*time.Second, func() bool { return len(a.Surfaces()) == 2 })
			panel := a.Surface("id:capture-panel")
			config := panel.Config()
			if config.Kind != nsgotest.SurfacePanel || !config.Floating || !config.Transparent || !config.NoAnimation || config.Width != 640 || config.Height != 480 || config.NoActivate {
				t.Fatalf("not a floating input panel: %+v", config)
			}
			if len(panel.Window()) == 0 || panel.Window()[len(panel.Window())-1].Action != nsgotest.WindowOrderFront {
				t.Fatal("panel not activated")
			}
			panel.WaitFor("id:text", time.Second)
			checkMain()
			closed := func() {
				t.Helper()
				a.WaitUntil(2*time.Second, func() bool { return len(a.Surfaces()) == 1 })
				checkMain()
			}
			switch scenario {
			case "empty":
				panel.Key("ctrl+enter")
				panel.WaitFor("text:请填写需求原文", time.Second)
				panel.Key("escape")
				closed()
				return
			case "retry", "slowRead":
				fire()
			case "manualRetry", "typing":
				if scenario == "typing" {
					fire()
					select {
					case <-waiting:
					case <-time.After(time.Second):
						t.Fatal("retry did not start")
					}
				}
				panel.Type("id:text", "手动录入")
				a.Settle()
				if scenario == "manualRetry" {
					fire()
				} else {
					unblock()
					<-returned
				}
				a.Settle()
				if panel.Find("id:text").Text != "手动录入" || scenario == "manualRetry" && calls.Load() != 1 {
					t.Fatal("manual input not protected")
				}
				return
			}
			panel.WaitUntil(time.Second, func() bool { return panel.Find("id:text").Text == text })
			if scenario != "slowName" && panel.Find("id:source").Text != "测试软件" {
				t.Fatal("source missing")
			}
			if scenario == "slowRead" {
				unblock()
				<-returned
				a.Settle()
				if calls.Load() != 2 || panel.Find("id:text").Text != text {
					t.Fatal("late read replaced retry")
				}
			}
			switch scenario {
			case "discard":
				panel.Key("escape")
				closed()
				return
			case "cancel":
				panel.Type("id:headline", "暂存标题")
				panel.Key("escape")
				panel.WaitFor("id:draft-continue", time.Second)
				panel.Press("id:draft-continue")
				if panel.Find("id:text").Text != text {
					t.Fatal("draft lost")
				}
				panel.Close()
				panel.Press("id:draft-keep")
				closed()
				a.WaitFor("text:本机草稿 · 1", time.Second)
				return
			case "classification":
				if panel.Exists("id:owner") || !panel.Exists("id:module") {
					t.Fatal("module must be available before opening scheduling")
				}
				project := panel.Find("id:project").WindowFrame()
				module := panel.Find("id:module").WindowFrame()
				person := panel.Find("id:sourcePerson").WindowFrame()
				if project.Origin.Y != module.Origin.Y || module.Origin.Y != person.Origin.Y ||
					project.Origin.X+project.Size.Width > module.Origin.X || module.Origin.X+module.Size.Width > person.Origin.X ||
					person.Origin.X+person.Size.Width > config.Width || person.Origin.Y+person.Size.Height > panel.Find("id:headline").WindowFrame().Origin.Y {
					t.Fatalf("capture classification layout: %+v %+v %+v", project, module, person)
				}
				panel.Type("id:project", "销售")
				panel.Type("id:module", "报价")
				panel.Type("id:sourcePerson", "宋琳")
				panel.Clear("id:project")
				panel.Type("id:project", "交付")
				if panel.Find("id:module").Text != "" {
					t.Fatal("stale module after changing project")
				}
				panel.Type("id:module", "排期")
				panel.Press("id:capture-more")
				panel.Press("id:capture-more")
				fire()
				if calls.Load() != 1 || panel.Find("id:sourcePerson").Text != "宋琳" {
					t.Fatal("repeated capture lost the requester")
				}
			case "remembered":
				panel.WaitUntil(time.Second, func() bool { return panel.Find("id:project").Text == "交付" })
				if panel.Find("id:module").Text != "" {
					t.Fatal("restored a deleted module")
				}
				panel.Key("escape")
				closed()
				return
			case "details":
				panel.Type("id:module", "排期模块")
				panel.Press("id:capture-more")
				panel.Type("id:owner", "张工")
				panel.Type("id:plan", "2027-01-04")
				panel.Type("id:days", "400")
				panel.Key("ctrl+enter")
				panel.WaitFor("text:工时请填写 0 到 365 之间的天数", time.Second)
				panel.Clear("id:days")
				panel.Type("id:days", "0.5")
			case "tray":
				panel.Type("id:headline", "新的标题")
				fire()
				if len(a.Surfaces()) != 2 || calls.Load() != 1 || panel.Find("id:headline").Text != "新的标题" {
					t.Fatal("repeated shortcut replaced the panel")
				}
				checkMain()
			}
			if scenario == "tray" || scenario == "draft" {
				panel.Key("ctrl+enter")
			} else {
				panel.Press("id:save")
			}
			closed()
			switch scenario {
			case "classification":
				c.PressAndSettle("item-1")
				c.PressAndSettle("assign")
				c.Wait("sourcePerson")
				for id, want := range map[string]string{"project": "交付", "module": "排期", "sourcePerson": "宋琳", "source": "测试软件", "owner": ""} {
					if got := a.Find("id:" + id).Text; got != want {
						t.Fatalf("saved %s = %q, want %q", id, got, want)
					}
				}
				fire()
				a.WaitUntil(2*time.Second, func() bool { return len(a.Surfaces()) == 2 })
				second := a.Surface("id:capture-panel")
				second.WaitUntil(time.Second, func() bool {
					return second.Find("id:project").Text == "交付" && second.Find("id:module").Text == "排期"
				})
				if v, _ := a.Storage().GetItem("hopper.capture.classification"); v != `{"project":"交付","module":"排期"}` {
					t.Fatal("unexpected capture preferences", v)
				}
				second.Press("id:choose-project")
				second.Key("ctrl+enter")
				second.WaitFor("id:option-交付", time.Second)
				second.Key("escape")
				second.Press("id:choose-project")
				second.Press("id:option-交付")
				second.Press("id:choose-module")
				second.Press("id:option-排期")
				if second.Find("id:module").Text != "排期" || second.Find("id:project").Text != "交付" || second.Find("id:sourcePerson").Text != "" {
					t.Fatal("catalog selection or fresh requester incorrect")
				}
				second.Clear("id:project")
				second.Key("escape")
				second.Press("id:draft-discard")
				a.WaitUntil(time.Second, func() bool { return len(a.Surfaces()) == 1 })
				fire()
				a.WaitUntil(time.Second, func() bool { return len(a.Surfaces()) == 2 })
				third := a.Surface("id:capture-panel")
				third.WaitUntil(time.Second, func() bool {
					return third.Find("id:project").Text == "交付" && third.Find("id:module").Text == "排期"
				})
				third.Clear("id:project")
				third.Key("ctrl+enter")
				a.WaitUntil(time.Second, func() bool { return len(a.Surfaces()) == 1 })
				if _, ok := a.Storage().GetItem("hopper.capture.classification"); ok {
					t.Fatal("cleared classification retained")
				}
			case "settings":
				c.Wait("settings-dialog")
				c.Press("close-settings")
				c.Wait("item-1")
			case "finder":
				if a.Find("id:finder-query").Text != "查找内容" {
					t.Fatal("finder state lost")
				}
			case "tray":
				fire()
				a.WaitUntil(2*time.Second, func() bool { return len(a.Surfaces()) == 2 })
				checkMain()
				if calls.Load() != 2 || a.Surface("id:capture-panel").Find("id:headline").Text != "" {
					t.Fatal("reopened panel retained previous task")
				}
			}
		})
	}
}

// The native test host does not expose global keyboard input. Route the real
// registration callback through its UI thread, with a private sample selection.
func nativeCapture(t *testing.T, root uitest.View) {
	trigger := make(chan func(), 1)
	var appearance func(core.Appearance)
	a := nsgotest.StartApp(t, func(cx *core.Scope) {
		capture.Source.Provide(cx, capture.Provider{
			Foreground: func() uintptr { return 0x7fffffff },
			Read: func(uintptr) string {
				return "订单导出增加交付日期\n列表中支持按项目筛选，并保留上次选择。"
			},
			Application: func(uintptr) string { return "示例文档" },
		})
		capture.Register.Provide(cx, func(s *core.Scope, key string, start func()) *core.HotKey {
			appearance = func(mode core.Appearance) { s.Post(func() { s.SetAppearance(mode) }) }
			trigger <- func() { s.Post(start) }
			return s.RegisterHotKey(key, start)
		})
		cx.SetMainView(root)
	}, nsgotest.Size(1180, 780), nsgotest.Storage(map[string]string{closeKey: "tray", "hopper.updates.mode": "off"}))
	a.WaitFor("id:settings", 5*time.Second)
	var fire func()
	select {
	case fire = <-trigger:
	case <-time.After(time.Second):
		t.Fatal("shortcut not bound")
	}
	main := a.Surface("index:0")
	main.Close()
	a.WaitUntil(3*time.Second, func() bool {
		commands := main.Window()
		return len(commands) > 0 && commands[len(commands)-1].Action == nsgotest.WindowHide
	})
	before := len(main.Window())
	appearance(core.AppearanceLight)
	fire()
	a.WaitUntil(4*time.Second, func() bool { return len(a.Surfaces()) == 2 })
	w := a.Surface("id:capture-panel")
	w.WaitFor("id:save", 3*time.Second)
	w.WaitFor("id:module", time.Second)
	w.Type("id:project", "订单系统")
	w.Type("id:module", "订单导出")
	w.Type("id:sourcePerson", "宋琳")
	w.Screenshot("capture-window")
	w.Press("id:capture-more")
	w.WaitFor("id:owner", time.Second)
	w.Screenshot("capture-details")
	appearance(core.AppearanceDark)
	a.Settle()
	w.Screenshot("capture-dark")
	for _, id := range []string{"text", "headline", "project", "source", "sourcePerson", "module", "owner", "plan", "days"} {
		box := w.Find("id:" + id).WindowFrame()
		if box.Origin.Y < 48 || box.Origin.Y+box.Size.Height > 418 || box.Size.Width < 100 || box.Size.Height < 32 {
			t.Fatalf("%s outside panel: %+v", id, box)
		}
	}
	w.Type("id:owner", "张工")
	fire()
	a.Settle()
	if len(a.Surfaces()) != 2 || w.Find("id:owner").Text != "张工" {
		t.Fatal("capture form replaced")
	}
	w.Key("escape")
	w.WaitFor("id:draft-continue", time.Second)
	w.Press("id:draft-continue")
	w.WaitFor("id:owner", time.Second)
	w.Key("ctrl+enter")
	a.WaitUntil(3*time.Second, func() bool { return len(a.Surfaces()) == 1 })
	fire()
	a.WaitUntil(4*time.Second, func() bool { return len(a.Surfaces()) == 2 })
	reopened := a.Surface("id:capture-panel")
	reopened.WaitFor("id:module", time.Second)
	reopened.WaitUntil(time.Second, func() bool {
		return reopened.Find("id:project").Text == "订单系统" && reopened.Find("id:module").Text == "订单导出"
	})
	if reopened.Find("id:sourcePerson").Text != "" {
		t.Fatal("restored requester")
	}
	reopened.Key("escape")
	a.WaitUntil(3*time.Second, func() bool { return len(a.Surfaces()) == 1 })
	if len(main.Window()) != before {
		t.Fatal("main window received a command")
	}
}
