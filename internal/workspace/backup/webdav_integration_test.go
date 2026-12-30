//go:build !js

package backup

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestBackupWebDAV(t *testing.T) {
	w, _ := backupFixture(t)
	ctx := context.Background()
	var name string
	var saved []byte
	server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		if !ok || user != "tester" || pass != "not-persisted" {
			http.Error(rw, "private-error", 401)
			return
		}
		if r.URL.Path == "/redirect/" {
			rw.Header().Set("Location", "/forward/")
			rw.WriteHeader(307)
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/files/个人/") {
			t.Error("unexpected path", r.URL.Path)
			rw.WriteHeader(404)
			return
		}
		switch r.Method {
		case "PROPFIND":
			if r.Header.Get("Depth") != "1" {
				t.Error("wrong depth")
			}
			rw.WriteHeader(207)
			fmt.Fprintf(rw, `<D:multistatus xmlns:D="DAV:"><D:response><D:href>/files/个人/%s</D:href></D:response><D:response><D:href>https://other.invalid/files/个人/hopper-20260804T010203.112Z-1234567890abcdef.json</D:href></D:response><D:response><D:href>/files/个人/other.json</D:href></D:response></D:multistatus>`, name)
		case "PUT":
			if r.Header.Get("If-None-Match") != "*" {
				t.Error("missing write protection")
			}
			name = strings.TrimPrefix(r.URL.Path, "/files/个人/")
			saved, _ = io.ReadAll(r.Body)
			if bytes.Contains(saved, []byte("not-persisted")) || bytes.Contains(saved, []byte("private-")) {
				t.Error("credentials in body")
			}
			rw.WriteHeader(201)
		case "GET":
			if r.URL.Path != "/files/个人/"+name {
				t.Error("incorrect filename")
			}
			rw.Write(saved)
		default:
			t.Error("unexpected method")
		}
	}))
	defer server.Close()
	target := backupTarget{Remote: true, Endpoint: server.URL + "/files/个人", Username: "tester", Password: "not-persisted"}
	if l := w.BackupList(ctx, target); l.Error != "" || len(l.Names) != 0 {
		t.Fatal(l)
	}
	uploaded := w.BackupCreate(ctx, target)
	if uploaded.Error != "" {
		t.Fatal(uploaded)
	}
	if l := w.BackupList(ctx, target); !slices.Equal(l.Names, []string{uploaded.Name}) {
		t.Fatal(l)
	}
	p := w.BackupPreview(ctx, target, uploaded.Name)
	if p.Tasks != 3 || p.Token == "" {
		t.Fatal(p)
	}
	if r := w.BackupRestore(ctx, p.Token); r.Error != "" {
		t.Fatal(r)
	}
	target.Endpoint = server.URL + "/redirect"
	if r := w.BackupList(ctx, target); r.Error != "backup.protocol" {
		t.Fatal(r)
	}
	target.Password = "wrong"
	if r := w.BackupList(ctx, target); r.Error != "backup.auth" {
		t.Fatal(r)
	}
}
