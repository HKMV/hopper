package main

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestPoolContinuityPhone(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 640), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("quick-text")
	a.Resize(320, 640)
	for i, text := range []string{"订单查询", "退货统计"} {
		a.Type("id:quick-text", text)
		press("quick-save")
		wait(fmt.Sprintf("item-%d", i+1))
	}
	press("pool-multi")
	press("pool-all")
	a.Type("id:pool-search", "订单")
	a.WaitFor("text:已选 2 项，当前可见 1 项", time.Second)
	press("pool-all")
	press("clear-search")
	a.WaitFor("text:已选 2 项，当前可见 2 项", time.Second)
	press("pool-filters")
	press("pool-scope")
	press("pool-scope-today")
	press("filters-results")
	a.WaitFor("text:批量分派 (2)", time.Second)
	press("pool-multi")
	a.Type("id:pool-search", "订单")
	a.Type("id:quick-text", "新发票")
	if nsgotest.Target() == "" {
		for _, h := range []core.Points{290, 320, 350} {
			env.KeyboardHeight = h
			a.SetEnvironment(env)
			a.Settle()
			for _, id := range []string{"quick-text", "quick-save"} {
				b := a.Find("id:" + id).WindowFrame()
				t.Logf("keyboard top %.0f, %s %+v", 640-h, id, b)
				if b.Origin.Y < 24 || b.Size.Height < 32 || b.Origin.Y+b.Size.Height > 641-h || a.Exists("id:pool-search") {
					t.Fatalf("keyboard overlaps %s at %.0f", id, h)
				}
			}
		}
		env.KeyboardHeight = 0
		a.SetEnvironment(env)
		a.Settle()
	}
	press("quick-save")
	a.WaitFor("text:已收集需求 #3", 3*time.Second)
	selectSection(a, 1)
	selectSection(a, 0)
	wait("clear-search")
	wait("clear-filters")
	wait("item-1")
	if a.Exists("id:item-2") || a.Exists("id:item-3") {
		t.Fatal("search was reset during capture or navigation")
	}
	press("clear-search")
	wait("item-3")
	wait("item-2")
	reset := a.Find("id:clear-filters").WindowFrame()
	projects := a.Find("id:manage-projects").WindowFrame()
	if reset.Size.Height < 43 || reset.Origin.Y != projects.Origin.Y || reset.Origin.X+reset.Size.Width > projects.Origin.X {
		t.Fatalf("filter reset must share the heading row with projects: %+v, %+v", reset, projects)
	}
	a.Screenshot("continuity-phone")
	press("clear-filters")
	a.WaitFor("text:待分派  3", 2*time.Second)
	if a.Exists("id:clear-filters") {
		t.Fatal("reset did not clear the active view")
	}
}

func TestAssignmentNavigation(t *testing.T) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 800), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("quick-text")
	a.Resize(1180, 800)
	a.Type("id:quick-text", "订单查询")
	press("quick-save")
	wait("item-1")
	press("direct-open")
	wait("direct-owner")
	a.Type("id:direct-owner", "林川")
	press("direct-week")
	press("nav-1")
	press("action-keep")
	wait("direct-owner")
	a.WaitFor("text:林川", time.Second)
	press("settings")
	press("action-keep")
	press("nav-1")
	press("action-discard-confirm")
	wait("span-0")
	press("nav-0")
	wait("item-1")
	press("direct-open")
	wait("direct-owner")
	if a.Exists("text:林川") {
		t.Fatal("discarded edits were applied")
	}
	a.Type("id:direct-owner", "林川")
	press("direct-apply")
	a.WaitFor("text:撤销", time.Second)
	a.Press("text:撤销")
	wait("item-1")
	a.WaitFor("text:已撤销分派", 2*time.Second)
	a.Screenshot("continuity-desktop")
}

func TestBackupSettings(t *testing.T)       { checkBackupSettings(t, 1180) }
func TestBackupSettingsPhone(t *testing.T)  { checkBackupSettings(t, 320) }
func TestBackupSettingsTablet(t *testing.T) { checkBackupSettings(t, 768) }
func checkBackupSettings(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en-US", Dark: true}
	if width == 320 {
		env.Idiom = core.IdiomPhone
		env.Locale = "zh-CN"
	} else if width == 1180 {
		env.OS = core.OSWindows
		env.Idiom = core.IdiomDesktop
		env.Dark = false
	}
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 760), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 4*time.Second) }
	press := func(id string) {
		t.Helper()
		wait(id)
		// The backup list loads asynchronously and disables actions during I/O.
		a.WaitUntil(3*time.Second, func() bool { return a.Enabled("id:" + id) })
		a.Press("id:" + id)
		a.Settle()
	}
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	open := func() {
		t.Helper()
		press("settings")
		wait("settings-search")
		a.Type("id:settings-search", "WebDAV")
		a.Settle()
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:settings-appearance") && a.Exists("id:settings-dataTab") })
		press("settings-dataTab")
		wait("backup-settings")
		wait("backup-endpoint")
		a.Settle()
		a.ScrollIntoView("id:backup-local")
		press("backup-local")
	}
	closeSettings := func() {
		t.Helper()
		if a.Exists("id:settings-back") {
			press("settings-back")
		}
		press("close-settings")
		wait("quick-text")
	}
	wait("quick-text")
	a.Resize(core.Points(width), 760)
	a.Type("id:quick-text", "Original")
	press("quick-save")
	wait("item-1")
	open()
	scroll("backup-dav")
	wait("backup-endpoint")
	a.Screenshot(fmt.Sprintf("dav-%d", width))
	scroll("backup-local")
	a.Settle()
	scroll("backup-create")
	wait("backup-restore-0")
	closeSettings()
	a.Type("id:quick-text", "Later")
	press("quick-save")
	wait("item-2")
	open()
	scroll("backup-restore-0")
	press("backup-cancel")
	wait("backup-restore-0")
	scroll("backup-restore-0")
	wait("backup-confirm")
	a.Screenshot(fmt.Sprintf("restore-%d", width))
	press("backup-confirm")
	wait("backup-restore-1")
	closeSettings()
	wait("item-1")
	if a.Exists("id:item-2") {
		t.Fatal("backup restore did not replace the newer task")
	}
	open()
	scroll("backup-restore-0")
	press("backup-confirm")
	wait("backup-restore-2")
	closeSettings()
	wait("item-2")
	wait("item-1")
}

func TestPoolSavedViewAndScroll(t *testing.T) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(1180, 720), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	wait("quick-text")
	a.Resize(1180, 720)
	for i := 1; i <= 9; i++ {
		a.Type("id:quick-text", fmt.Sprintf("Request %d", i))
		press("quick-save")
		wait(fmt.Sprintf("item-%d", i))
	}
	press("scope-today")
	press("pool-filters")
	wait("filters-pin")
	a.ScrollIntoView("id:filters-pin")
	press("filters-pin")
	wait("scope-all")
	press("scope-all")
	press("pool-filters")
	wait("filters-load")
	a.ScrollIntoView("id:filters-load")
	press("filters-load")
	a.WaitFor("text:今日采集  9", 2*time.Second)
	a.ScrollIntoView("id:item-1")
	a.Settle()
	y := a.Find("id:item-1").WindowFrame().Origin.Y
	press("nav-1")
	press("nav-0")
	wait("item-1")
	a.Settle()
	after := a.Find("id:item-1").WindowFrame().Origin.Y
	if after > y+2 || after < y-2 || y >= 720 {
		t.Fatalf("scroll offset not restored, before %.1f after %.1f", y, after)
	}
	press("item-2")
	a.Key("ArrowDown")
	a.Settle()
	a.Key("Enter")
	wait("editor-dialog")
	a.WaitFor("id:editor-dialog >> text:Request 1", 2*time.Second)
}

// Use a loopback collection to exercise the real TSX inputs, authentication,
// snapshot upload and replacement without access to anyone's storage.
func TestWebDAVSettingsRoundTrip(t *testing.T) {
	if nsgotest.Target() != "" {
		t.Skip("requires a loopback server in the same test process")
	}
	var mu sync.Mutex
	var file string
	var payload []byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		if !ok || user != "tester" || pass != "app-pass" {
			w.WriteHeader(401)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		switch r.Method {
		case "PROPFIND":
			w.WriteHeader(207)
			fmt.Fprintf(w, `<d:multistatus xmlns:d="DAV:"><d:response><d:href>%s</d:href></d:response></d:multistatus>`, file)
		case "PUT":
			file = r.URL.Path
			payload, _ = io.ReadAll(r.Body)
			if !bytes.Contains(payload, []byte("Original")) || bytes.Contains(payload, []byte("app-pass")) {
				t.Error("invalid backup payload")
			}
			w.WriteHeader(201)
		case "GET":
			if file == "" || file != r.URL.Path {
				w.WriteHeader(404)
				return
			}
			w.Write(payload)
		default:
			w.WriteHeader(405)
		}
	}))
	defer server.Close()
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, App, nsgotest.Size(360, 750), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) {
		t.Helper()
		wait(id)
		// The backup list loads asynchronously and disables actions during I/O.
		a.WaitUntil(3*time.Second, func() bool { return a.Enabled("id:" + id) })
		a.Press("id:" + id)
		a.Settle()
	}
	click := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	open := func() {
		t.Helper()
		press("settings")
		click("settings-dataTab")
		click("backup-dav")
		wait("backup-password")
	}
	closePage := func() { t.Helper(); press("settings-back"); press("close-settings"); wait("quick-text") }
	wait("quick-text")
	a.Type("id:quick-text", "Original")
	press("quick-save")
	wait("item-1")
	open()
	a.Type("id:backup-endpoint", server.URL+"/files/")
	a.Type("id:backup-username", "tester")
	a.Type("id:backup-password", "app-pass")
	click("backup-connect")
	wait("backup-status")
	click("backup-create")
	wait("backup-restore-0")
	closePage()
	a.Type("id:quick-text", "Later")
	press("quick-save")
	wait("item-2")
	open()
	click("backup-connect")
	a.WaitFor("text:认证失败或目录权限不足，请检查用户名和应用密码。", 3*time.Second)
	a.Type("id:backup-password", "app-pass")
	click("backup-connect")
	wait("backup-restore-0")
	click("backup-restore-0")
	press("backup-confirm")
	a.WaitFor("text:已恢复工作区。恢复前的数据已保存到本机。", 3*time.Second)
	click("backup-local")
	wait("backup-restore-0")
	closePage()
	wait("item-1")
	if a.Exists("id:item-2") {
		t.Fatal("remote snapshot not restored")
	}
}
