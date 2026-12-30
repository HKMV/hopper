package studio

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Exercise the same request and approval flow in native and wasm runtimes.
func Generation(t *testing.T, root uitest.View, phone bool) {
	var calls atomic.Int32
	replies := []string{
		`{"body":"R1 Filter by batch\nR2 Preserve sort","questions":["Exact?"],"title":"Batch filter","evidence":{"title":"batch"}}`,
		`{"body":"R1 Batch filter UI","spec":{"template":"list","title":"Orders","fields":["Order","Batch"],"rows":[["A","B01"],["B","B02"]],"action":"Filter"}}`,
	}
	if !phone {
		replies = append(replies[:1], `{"body":"R1 Multiple batches\nR2 Unwanted change"}`, replies[1])
	}
	replies = append(replies, `{"rows":[{"code":"T1","title":"Bad reference","reference":"R99","acceptance":"ok"}]}`, `{"rows":[{"code":"T1","title":"Filter UI","reference":"R1","acceptance":"Filter results"},{"code":"T2","title":"Verify results","needs":["T1"],"acceptance":"Sorted"}]}`)
	previous := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = previous })
	http.DefaultTransport = nsgotest.NewHTTPTransport(map[string]nsgotest.HTTPHandler{
		"POST https://models.invalid/v1/chat/completions": func(r *http.Request) (nsgotest.HTTPResponse, error) {
			data, err := io.ReadAll(r.Body)
			i := calls.Add(1) - 1
			expected := "Filter by batch"
			if !phone && int(i) >= len(replies)-2 {
				expected = "Multiple batches"
			}
			if err != nil || int(i) >= len(replies) || !strings.Contains(string(data), `"model":"alpha"`) || !strings.Contains(string(data), expected) || strings.Contains(string(data), "test-only") || r.Header.Get("Authorization") != "Bearer test-only" {
				return nsgotest.HTTPResponse{Status: 400}, nil
			}
			if int(i) >= len(replies)-2 && !strings.Contains(string(data), "Batch filter UI") {
				return nsgotest.HTTPResponse{Status: 400}, nil
			}
			content, _ := json.Marshal(replies[i])
			return nsgotest.HTTPResponse{Body: []byte(`{"choices":[{"message":{"content":` + string(content) + `}}]}`)}, nil
		},
		"GET https://models.invalid/v1/models": func(r *http.Request) (nsgotest.HTTPResponse, error) {
			if r.Header.Get("Authorization") != "Bearer test-only" {
				return nsgotest.HTTPResponse{Status: http.StatusUnauthorized}, nil
			}
			return nsgotest.HTTPResponse{Body: []byte(`{"data":[{"id":"alpha"},{"id":"beta"}]}`)}, nil
		},
	})
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	if phone {
		env.OS = core.OSAndroid
		env.Idiom = core.IdiomPhone
	}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	a.WaitFor("id:settings", 3*time.Second)
	if phone {
		a.Resize(320, 760)
	}
	a.Press("id:settings")
	a.WaitFor("id:open-ai", time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-endpoint", time.Second)
	a.Press("id:ai-enabled")
	a.Type("id:ai-endpoint", "https://models.invalid/v1")
	a.Type("id:ai-key", "test-only")
	a.ScrollIntoView("id:ai-discover")
	a.Press("id:ai-discover")
	a.WaitFor("id:ai-found-alpha", 3*time.Second)
	a.ScrollIntoView("id:ai-found-alpha")
	a.Press("id:ai-found-alpha")
	a.ScrollIntoView("id:ai-add-selected")
	a.Press("id:ai-add-selected")
	a.WaitFor("id:ai-model-alpha", time.Second)
	a.Press("id:ai-save")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:ai-save") })
	a.WaitFor("id:open-ai", 3*time.Second)
	a.Press("id:close-settings")
	a.Press("id:new")
	uitest.ExpandNew(a)
	a.WaitFor("id:text", time.Second)
	a.Type("id:text", "Filter by batch")
	a.Press("id:open-studio")
	press := func(id string) {
		t.Helper()
		a.WaitFor("id:"+id, 3*time.Second)
		switch id {
		case "studio-ui", "studio-back", "studio-split", "split-back":
		case "studio-prepare", "studio-send", "studio-adopt", "studio-confirm", "split-prepare", "split-send":
			if !phone {
				a.ScrollIntoView("id:" + id)
			}
		default:
			a.ScrollIntoView("id:" + id)
		}
		a.Press("id:" + id)
	}
	press("studio-prepare")
	if calls.Load() != 0 {
		t.Fatal("sent before approval")
	}
	press("studio-send")
	press("studio-adopt")
	press("accept-title")
	if !phone {
		press("studio-prepare")
		press("studio-send")
		press("studio-merge-R1")
		a.WaitUntil(time.Second, func() bool { return a.Find("id:studio-body").Text == "R1 Multiple batches\nR2 Preserve sort" })
		press("studio-reject")
	}
	press("studio-confirm")
	press("studio-ui")
	press("studio-prepare")
	press("studio-send")
	a.WaitFor("id:design-preview", 3*time.Second)
	press("studio-adopt")
	press("preview-phone")
	press("preview-state-error")
	press("preview-recover")
	press("preview-row-0")
	press("preview-back")
	if !phone {
		press("preview-desktop")
	}
	a.ScrollIntoView("id:preview-screen")
	if phone {
		a.Screenshot("generated-phone")
	} else {
		a.Screenshot("generated-preview")
	}
	press("studio-confirm")
	press("studio-split")
	press("split-prepare")
	if int(calls.Load()) != len(replies)-2 {
		t.Fatal("split sent before consent")
	}
	press("split-send")
	a.WaitFor("id:split-error", 3*time.Second)
	press("split-send")
	a.WaitFor("id:split-edit-T2", 3*time.Second)
	press("split-edit-T2")
	a.WaitFor("id:split-linked-T1", time.Second)
	if phone {
		a.Press("id:split-list")
	}
	press("split-back")
	press("studio-back")
	a.WaitFor("text:Filter by batch", time.Second)
	a.WaitFor("text:Batch filter", time.Second)
	if int(calls.Load()) != len(replies) {
		t.Fatal("unexpected generation count")
	}
}

// Simulate a provider ignoring the requested edit scope and an editor that
// keeps changing while a proposal is in flight. No real network requests.
func Minimized(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en"}
	if width == 768 {
		env.Idiom = core.IdiomTablet
	}
	if width >= 1000 {
		env.OS, env.Idiom = core.OSWindows, core.IdiomDesktop
	}
	var count atomic.Int32
	release := make(chan struct{}, 3)
	previous := http.DefaultTransport
	t.Cleanup(func() { close(release); http.DefaultTransport = previous })
	http.DefaultTransport = nsgotest.NewHTTPTransport(map[string]nsgotest.HTTPHandler{
		"POST https://models.invalid/v1/chat/completions": func(r *http.Request) (nsgotest.HTTPResponse, error) {
			n := count.Add(1)
			payload, _ := io.ReadAll(r.Body)
			if n < 3 && !strings.Contains(string(payload), "reviseOnly") {
				return nsgotest.HTTPResponse{Status: 400}, nil
			}
			select {
			case <-release:
			case <-r.Context().Done():
				return nsgotest.HTTPResponse{}, r.Context().Err()
			case <-time.After(6 * time.Second):
				return nsgotest.HTTPResponse{Status: 408}, nil
			}
			body := `{"body":"R1 Revised\nR2 Disallowed","questions":["Ignore"]}`
			if n == 3 {
				body = `{"rows":[{"code":"T1","title":"Filter UI","acceptance":"Sorted"}]}`
			}
			content, _ := json.Marshal(body)
			return nsgotest.HTTPResponse{Body: []byte(`{"choices":[{"message":{"content":` + string(content) + `}}]}`)}, nil
		},
	})
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 4*time.Second)
	wait, press := controls.Wait, controls.Press
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(core.Points(width), 780)
	press("new")
	uitest.ExpandNew(a)
	wait("text")
	a.Type("id:text", "Order form")
	scroll("open-studio")
	press("studio-config")
	press("ai-enabled")
	a.Type("id:ai-endpoint", "https://models.invalid/v1")
	a.ScrollIntoView("id:ai-model-id")
	a.Type("id:ai-model-id", "demo")
	scroll("ai-add-model")
	press("ai-save")
	wait("studio-body")
	a.Type("id:studio-body", "R1 Original\nR2 Manual")
	for i := 1; i <= 2; i++ {
		scroll("studio-rule-R1")
		press("studio-prepare")
		if int(count.Load()) != i-1 {
			t.Fatal("sent before consent")
		}
		if width >= 1000 {
			scroll("studio-send")
		} else {
			press("studio-send")
		}
		press("studio-minimize")
		wait("flow-stop")
		if a.Enabled("id:save") {
			t.Fatal("save must not discard a pending proposal")
		}
		if i == 1 {
			a.Type("id:text", " changed")
		}
		release <- struct{}{}
		wait("flow-review")
		press("flow-review")
		wait("studio-adopt")
		if i == 1 {
			wait("studio-stale-proposal")
			if a.Enabled("id:studio-adopt") {
				t.Fatal("stale proposal can overwrite draft")
			}
			press("studio-reject")
			continue
		}
		if width >= 1000 {
			wait("studio-before")
		}
		press("studio-adopt")
		a.WaitFor("text:R1 Revised\nR2 Manual", 2*time.Second)
		press("studio-confirm")
		press("studio-back")
	}
	wait("flow-progress")
	for _, id := range []string{"edit-design-requirements", "edit-design-ui", "flow-next"} {
		frame := a.Find("id:" + id).WindowFrame()
		if frame.Origin.X < 0 || frame.Origin.X+frame.Size.Width > core.Points(width+1) || (width < 1000 && frame.Size.Height < 44) {
			t.Fatalf("invalid %s geometry %+v", id, frame)
		}
	}
	scroll("flow-next")
	wait("studio-body")
	a.Type("id:studio-body", "R1 Tech")
	press("studio-confirm")
	press("studio-back")
	scroll("open-split")
	press("split-prepare")
	press("split-send")
	press("split-minimize")
	wait("flow-stop")
	release <- struct{}{}
	wait("flow-review")
	press("flow-review")
	wait("split-edit-T1")
	if nsgotest.Target() == "" && width == 320 {
		scroll("split-prepare")
		press("split-send")
		press("split-minimize")
		wait("flow-stop")
		a.Back()
		press("flow-wait")
		a.Back()
		press("flow-cancel")
		a.WaitUntil(time.Second, func() bool { return !a.Exists("id:flow-notice") && a.Enabled("id:save") })
		scroll("staged-review")
		wait("split-edit-T1")
		if a.Exists("id:split-edit-T2") {
			t.Fatal("canceled generation changed staged rows")
		}
	}
}
