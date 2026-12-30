package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestStudioMinimized(t *testing.T)        { checkStudioMinimized(t, 320) }
func TestStudioMinimizedTablet(t *testing.T)  { checkStudioMinimized(t, 768) }
func TestStudioMinimizedDesktop(t *testing.T) { checkStudioMinimized(t, 1180) }

// Simulate a provider ignoring the requested edit scope and an editor that
// keeps changing while a proposal is in flight. No real network requests.
func checkStudioMinimized(t *testing.T, width int) {
	t.Helper()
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
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 4*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id) }
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	wait("new")
	a.Resize(core.Points(width), 780)
	press("new")
	expandNew(a)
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
