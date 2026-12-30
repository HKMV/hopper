package settings

import (
	"net/http"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// Exercise the model picker without an external server or a stored API key.
func AI(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN"}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 740), nsgotest.Environment(env))
	a.WaitFor("id:settings", 3*time.Second)
	a.Resize(320, 740)
	exerciseManualModels(t, a, "ai-settings-phone")
}

// Shrinking a desktop window must retain the same controls and save path as a phone.
func AINarrowDesktop(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	a.WaitFor("id:settings", 3*time.Second)
	a.Resize(390, 740)
	a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:shell") && a.Exists("id:settings") })
	exerciseManualModels(t, a, "ai-settings-narrow")
}

func exerciseManualModels(t *testing.T, a *nsgotest.App, shot string) {
	t.Helper()
	a.Press("id:settings")
	a.WaitFor("id:open-ai", time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-endpoint", time.Second)
	a.Press("id:ai-enabled")
	a.Press("id:ai-save")
	a.WaitFor("id:ai-settings-error", time.Second)
	a.Type("id:ai-endpoint", "https://example.invalid/v1")
	a.ScrollIntoView("id:ai-model-id")
	a.Type("id:ai-model-id", "first")
	a.ScrollIntoView("id:ai-add-model")
	a.Press("id:ai-add-model")
	a.WaitFor("id:ai-model-first", time.Second)
	a.ScrollIntoView("id:ai-model-id")
	a.Type("id:ai-model-id", "second")
	a.ScrollIntoView("id:ai-add-model")
	a.Press("id:ai-add-model")
	a.WaitFor("id:ai-model-second", time.Second)
	a.ScrollIntoView("id:ai-model-second")
	a.Press("id:ai-model-second")
	a.WaitUntil(time.Second, func() bool { return a.Find("id:ai-model-second").Props.Checked })
	a.Settle()
	first, second := a.Find("id:ai-remove-first").WindowFrame(), a.Find("id:ai-remove-second").WindowFrame()
	if first.Origin.X != second.Origin.X || first.Size != second.Size || first.Size.Height < 44 {
		t.Fatalf("misaligned model actions: %+v, %+v", first, second)
	}
	a.Screenshot(shot)
	a.Press("id:ai-save")
	a.WaitFor("id:open-ai", 2*time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-model-first", time.Second)
	a.WaitFor("id:ai-model-second", time.Second)
	if !a.Find("id:ai-enabled").Props.Checked {
		t.Fatal("AI setting was not saved")
	}
	a.WaitUntil(time.Second, func() bool { return a.Find("id:ai-model-second").Props.Checked })
	a.ScrollIntoView("id:ai-remove-second")
	a.Press("id:ai-remove-second")
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:ai-model-second") && a.Find("id:ai-model-first").Props.Checked })
	a.Press("id:ai-back")
	a.WaitFor("id:action-discard-confirm", time.Second)
	a.Press("id:action-discard-confirm")
	a.WaitFor("id:open-ai", time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-model-second", time.Second)
	a.WaitUntil(time.Second, func() bool { return a.Find("id:ai-model-second").Props.Checked })
	a.Press("id:ai-back")
}

// AIModelDiscovery runs in js/wasm too, where httptest cannot open a loopback socket.
func AIModelDiscovery(t *testing.T, root uitest.View) {
	previous := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = previous })
	http.DefaultTransport = nsgotest.NewHTTPTransport(map[string]nsgotest.HTTPHandler{
		"GET https://models.invalid/v1/models": func(r *http.Request) (nsgotest.HTTPResponse, error) {
			if r.Header.Get("Authorization") != "Bearer test-only" {
				return nsgotest.HTTPResponse{Status: http.StatusUnauthorized}, nil
			}
			return nsgotest.HTTPResponse{Body: []byte(`{"data":[{"id":"alpha"},{"id":"beta"}]}`)}, nil
		},
	})
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 780), nsgotest.Environment(env))
	a.WaitFor("id:settings", 3*time.Second)
	a.Press("id:settings")
	a.WaitFor("id:open-ai", time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-endpoint", time.Second)
	a.Type("id:ai-endpoint", "https://models.invalid/v1")
	a.Type("id:ai-key", "test-only")
	a.Press("id:ai-discover")
	a.WaitFor("id:ai-found-alpha", 3*time.Second)
	a.ScrollIntoView("id:ai-found-beta")
	a.Press("id:ai-found-alpha")
	a.Press("id:ai-found-beta")
	a.WaitFor("id:ai-add-selected", time.Second)
	a.ScrollIntoView("id:ai-add-selected")
	a.Press("id:ai-add-selected")
	a.WaitFor("id:ai-model-alpha", time.Second)
	a.WaitFor("id:ai-model-beta", time.Second)
	a.Screenshot("ai-settings-models")
	a.Press("id:ai-cancel")
	a.WaitFor("id:open-ai", time.Second)
	a.Press("id:open-ai")
	a.WaitFor("id:ai-key", time.Second)
	if a.Exists("id:ai-clear-key") || a.Exists("id:ai-model-alpha") {
		t.Fatal("canceled credentials or models persisted")
	}
}
