package settings

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Use a loopback collection to exercise the real TSX inputs, authentication,
// snapshot upload and replacement without access to anyone's storage.
func WebDAVRoundTrip(t *testing.T, root uitest.View) {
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
	a := nsgotest.Start(t, root, nsgotest.Size(360, 750), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait := controls.Wait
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
