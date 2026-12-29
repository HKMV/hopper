package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestProvider(t *testing.T) {
	const content = `{"title":"批次"}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-only" {
			t.Error("authorization missing")
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /service/v1/models":
			io.WriteString(w, `{"data":[{"id":"q"},{"id":""},{"id":"a"},{"id":"q"}]}`)
		case "POST /service/v1/chat/completions":
			var payload struct {
				Model    string
				Messages []struct{ Role, Content string }
			}
			if r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(r.Body).Decode(&payload) != nil || payload.Model != "q" || len(payload.Messages) != 2 || payload.Messages[0].Role != "system" || payload.Messages[0].Content != "rules" || payload.Messages[1].Role != "user" || payload.Messages[1].Content != "材料" {
				t.Error("invalid payload")
			}
			io.WriteString(w, `{"choices":[{"message":{"content":"{\"title\":\"批次\"}"}}]}`)
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	c := Config{Endpoint: server.URL + "/service/v1/", Key: "test-only"}
	ids, err := Models(t.Context(), c)
	if err != nil || !slices.Equal(ids, []string{"a", "q"}) {
		t.Fatal(ids, err)
	}
	if _, err = Generate(t.Context(), c, "rules", "材料"); err == nil || err.Error() != "ai.disabled" {
		t.Fatal(err)
	}
	c.Enabled = true
	if err = Validate(c); err == nil || err.Error() != "ai.model" {
		t.Fatal(err)
	}
	c.Model = "q"
	out, err := Generate(t.Context(), c, "rules", "材料")
	if err != nil || out != content {
		t.Fatal(out, err)
	}
	raw, err := json.Marshal(c)
	if err != nil || bytes.Contains(raw, []byte(c.Key)) {
		t.Fatal("key was serialized")
	}
}

func TestProviderBoundaries(t *testing.T) {
	for _, s := range []string{"http://example.test", "file:///home/a", "https://user:pass@localhost", "https://", "http://localhost.example.org", "https://example.org/v1?key=bad", "https://example.org#bad", "https://example.org#", "https://example.org?", "https://@example.org/v1"} {
		if err := Validate(Config{Endpoint: s}); err == nil || err.Error() != "ai.endpoint" {
			t.Errorf("accepted %q", s)
		}
	}
	for _, s := range []string{"http://[::1]:8080/v1", "http://localhost:8080", "https://example.test/v1"} {
		if err := Validate(Config{Endpoint: s}); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		status     int
		body, want string
	}{
		{401, "private error", "ai.auth"}, {429, "private error", "ai.rateLimit"}, {500, "private error", "ai.http"}, {200, "not JSON", "ai.invalid"}, {200, `{"data":[]}`, "ai.emptyModels"}, {200, strings.Repeat("x", 2<<20+1), "ai.tooLarge"}, {307, "", "ai.http"},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/models" {
				t.Error("redirect followed")
			}
			w.Header().Set("Location", "/forward")
			w.WriteHeader(tc.status)
			io.WriteString(w, tc.body)
		}))
		_, err := Models(t.Context(), Config{Endpoint: server.URL})
		server.Close()
		if err == nil || err.Error() != tc.want {
			t.Errorf("status %d: %v", tc.status, err)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := Models(ctx, Config{Endpoint: "http://127.0.0.1"}); err == nil || err.Error() != "ai.canceled" {
		t.Fatal(err)
	}
	ctx, cancel = context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer cancel()
	if _, err := Models(ctx, Config{Endpoint: "http://127.0.0.1"}); err == nil || err.Error() != "ai.timeout" {
		t.Fatal(err)
	}
}

func TestKeyStorage(t *testing.T) {
	if PersistentKey && runtime.GOOS != "windows" {
		t.Skip("requires a platform scope with a secure-store host")
	}
	dir := t.TempDir()
	for _, token := range []string{"", "test-only-secret-123456", `{"endpoint":"https://example.test/v1","key":"second-key"}`, "", ""} {
		if err := WriteKey(dir, token); err != nil {
			t.Fatal(err)
		}
		if value, err := ReadKey(dir); err != nil || value != token {
			t.Fatal("key mismatch", err)
		}
		files, err := os.ReadDir(dir)
		if err != nil {
			t.Fatal(err)
		}
		if (len(files) == 1) != (PersistentKey && token != "") || len(files) > 1 {
			t.Fatal("invalid storage")
		}
		for _, f := range files {
			raw, err := os.ReadFile(filepath.Join(dir, f.Name()))
			if err != nil || bytes.Contains(raw, []byte(token)) {
				t.Fatal("unprotected key")
			}
		}
	}
}
