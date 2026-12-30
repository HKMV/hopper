//go:build !js

package backup

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestBackupWebDAVDiagnostics(t *testing.T) {
	for code, key := range map[int]string{405: "backupNext.method", 429: "backupNext.busy", 504: "backupNext.timeout"} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) }))
		target := Target{Remote: true, Endpoint: server.URL}
		_, problem := target.list(context.Background())
		server.Close()
		if problem != key {
			t.Errorf("%d: %q", code, problem)
		}
	}
}

func TestWebDAVCollection(t *testing.T) {
	target := Target{}
	target.Endpoint = "http://192.168.1.2/dav"
	if u, _ := target.collection(); u != nil {
		t.Fatal("accepted private HTTP without consent")
	}
	target.AllowHTTP = true
	if u, _ := target.collection(); u == nil {
		t.Fatal("private HTTP opt-in ignored")
	}
	target.Endpoint = "http://example.org/dav"
	if u, _ := target.collection(); u != nil {
		t.Fatal("allowed public HTTP")
	}
	for _, addr := range []string{"https://example.org/dav?password=x", "https://user:secret@host/dav", "http://example.org/dav/", "file:///tmp/"} {
		target.Endpoint = addr
		if u, _ := target.collection(); u != nil {
			t.Fatal("accepted address", addr)
		}
	}
}
