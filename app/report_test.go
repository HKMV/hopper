package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestReportAI(t *testing.T)      { checkReportAI(t, 1180) }
func TestReportAIPhone(t *testing.T) { checkReportAI(t, 320) }

func checkReportAI(t *testing.T, width int) {
	t.Helper()
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	language := "English"
	point := "Added batch filtering to the order list."
	if width < 820 {
		env.OS, env.Idiom, env.Locale = core.OSAndroid, core.IdiomPhone, "zh-CN"
		language = "简体中文"
		point = "订单列表已支持按批次筛选。"
	}
	var calls atomic.Int32
	old := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = old })
	http.DefaultTransport = nsgotest.NewHTTPTransport(map[string]nsgotest.HTTPHandler{
		"POST https://models.invalid/v1/chat/completions": func(r *http.Request) (nsgotest.HTTPResponse, error) {
			var req struct {
				Model    string
				Messages []struct{ Content string }
			}
			n := int(calls.Add(1)) - 1
			periods := []string{"weekly", "weekly", "monthly", "annual"}
			if n >= len(periods) || json.NewDecoder(r.Body).Decode(&req) != nil || req.Model != "alpha" || len(req.Messages) != 2 {
				return nsgotest.HTTPResponse{Status: 400}, nil
			}
			payload := req.Messages[1].Content
			if !strings.Contains(payload, `"period":"`+periods[n]+`"`) || !strings.Contains(payload, language) || !strings.Contains(payload, "Batch filter") || strings.Contains(payload, "PrivateOwner") {
				return nsgotest.HTTPResponse{Status: 400}, nil
			}
			id := 1
			if n == 0 {
				id = 999
			}
			raw := fmt.Sprintf(`{"highlights":[{"text":%q,"ids":[%d]}]}`, point, id)
			body, _ := json.Marshal(raw)
			return nsgotest.HTTPResponse{Body: []byte(`{"choices":[{"message":{"content":` + string(body) + `}}]}`)}, nil
		},
	})
	a := nsgotest.Start(t, App, nsgotest.Size(core.Points(width), 780), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 4*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); a.Press("id:" + id) }
	checkWidth := func(ids ...string) {
		t.Helper()
		for _, id := range ids {
			b := a.Find("id:" + id).WindowFrame()
			if b.Size.Width <= 0 || b.Origin.X < -1 || b.Origin.X+b.Size.Width > core.Points(width+1) {
				t.Fatalf("%s outside %d-point window: %+v", id, width, b)
			}
		}
	}
	wait("new")
	a.Resize(core.Points(width), 780)
	selectSection(a, 3)
	wait("span-0")
	if a.Exists("id:report-prepare") {
		t.Fatal("offered to send an empty report")
	}
	a.Press("id:new")
	expandNew(a)
	wait("text")
	a.Type("id:text", "Batch filter")
	a.Type("id:owner", "PrivateOwner")
	a.Type("id:days", "1.5")
	press("this-week")
	a.Press("id:save")
	press("item-1")
	press("toggle")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-dialog") })
	selectSection(a, 3)
	wait("report-1")
	a.Settle()
	a.Press("id:today")
	a.Settle()
	press("report-prepare")
	press("report-setup")
	press("ai-enabled")
	a.Type("id:ai-endpoint", "https://models.invalid/v1")
	a.ScrollIntoView("id:ai-model-id")
	a.Type("id:ai-model-id", "alpha")
	a.Press("id:ai-save")
	// The desktop settings sidebar remains mounted throughout the save.
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:ai-save") })
	wait("open-ai")
	a.Press("id:close-settings")
	a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:settings-dialog") })
	for i := 0; i < 3; i++ {
		press(fmt.Sprintf("span-%d", i))
		wait("report-prepare")
		if a.Exists("id:report-point-0") {
			t.Fatal("previous summary survived period change")
		}
		press("report-prepare")
		if i == 0 {
			press("report-inspect")
			wait("report-payload")
			checkWidth("report-payload", "report-inspect", "report-cancel", "report-send")
			a.Screenshot(fmt.Sprintf("report-review-%d", width))
			press("report-cancel")
			press("report-prepare")
			if calls.Load() != 0 {
				t.Fatal("unexpected request before confirmation")
			}
			press("report-send")
			wait("report-error")
			if a.Exists("id:report-copy-brief") {
				t.Fatal("accepted an unknown ID")
			}
		}
		press("report-send")
		wait("report-point-0")
		a.WaitFor("text:"+point+" >> nth=0", time.Second)
		press("report-sources-0")
		wait("report-source-1")
		a.WaitFor("id:report-source-1 >> text:Batch filter", time.Second)
		checkWidth("report-prepare", "report-copy-brief", "report-point-0", "report-sources-0", "report-source-1")
		if i == 1 {
			press("report-prepare")
			press("report-cancel")
			wait("report-point-0")
		}
		if i == 2 {
			press("report-preview")
			wait("report-format-combined")
			wait("report-paper-title")
			checkWidth("report-format-brief", "report-format-combined", "report-format-details", "report-preview-copy")
			a.Screenshot(fmt.Sprintf("report-combined-%d", width))
			checkCopy := func(brief, details bool) {
				t.Helper()
				a.Press("id:report-preview-copy")
				if nsgotest.Target() == "" {
					a.WaitUntil(time.Second, func() bool {
						return strings.Contains(a.Clipboard, point+"  #1") == brief && strings.Contains(a.Clipboard, "PrivateOwner：") == details
					})
				}
			}
			checkCopy(true, true)
			a.Press("id:report-format-brief")
			checkCopy(true, false)
			a.Press("id:report-preview-edit")
			wait("report-preview-input")
			a.Clear("id:report-preview-input")
			a.Type("id:report-preview-input", "Only in summary")
			a.Press("id:report-format-details")
			checkCopy(false, true)
			a.Press("id:report-format-combined")
			checkCopy(true, true)
			a.Press("id:report-format-brief")
			a.WaitFor("id:report-preview-dialog >> text:Only in summary", 2*time.Second)
			a.Press("id:report-preview-close")
			a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:report-preview-dialog") })
			a.Screenshot(fmt.Sprintf("report-annual-%d", width))
			press("report-source-1")
			wait("editor-dialog")
			a.Press("id:cancel")
			wait("report-source-1")
		}
		if nsgotest.Target() == "" {
			press("report-copy-brief")
			a.WaitUntil(time.Second, func() bool {
				return strings.Contains(a.Clipboard, point+"  #1") && strings.Contains(a.Clipboard, "1.5")
			})
			press("copy")
			a.WaitUntil(time.Second, func() bool { return a.Clipboard == "PrivateOwner：\n\n1. Batch filter/1.5\n\n" })
			checkWidth("copy")
		}
	}
	// Revisit the report and use the exact saved summary draft without a new request.
	selectSection(a, 0)
	wait("quick-text")
	selectSection(a, 3)
	wait("report-point-0")
	a.WaitFor("text:"+point+" >> nth=0", time.Second)
	if nsgotest.Target() == "" {
		press("report-copy-final")
		a.WaitUntil(2*time.Second, func() bool { return a.Clipboard == "Only in summary" })
	}
	if calls.Load() != 4 {
		t.Fatalf("unexpected requests: %d", calls.Load())
	}
	press("previous")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:report-point-0") && !a.Exists("id:report-prepare") })
}
