//go:build !js

package workspace

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func backupFixture(t *testing.T) (*Workspace, string) {
	t.Helper()
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "active.sqlite3")
	d := testDB(t, dbPath, func(string) (string, bool, error) { return "", false, nil })
	stamp := time.Date(2026, 8, 4, 0, 0, 0, 0, time.UTC)
	initial := records{Tasks: []planner.Task{
		{ID: 3, Text: "child", ParentID: 1, Depends: "2", Days: 1.5, Owner: "A", Created: stamp, Plan: stamp},
		{ID: 1, Container: true, Text: "parent & source", Design: `{"ui":{"body":"draft"}}`, Project: "P", Module: "M", Created: stamp},
		{ID: 2, Text: "other", Created: stamp},
	}, Projects: []string{"P", "Empty"}, People: []string{"A", "B"}, Modules: map[string][]string{"P": {"M", "N"}}}
	if err := d.saveAll(initial, preferences{Theme: "indigo"}, modelPreferences{Endpoint: "private-endpoint", Secret: "private-key"}); err != nil {
		t.Fatal(err)
	}
	return &Workspace{database: d, backups: diskBackups(dir)}, dbPath
}
func TestBackupRoundTrip(t *testing.T) {
	w, path := backupFixture(t)
	ctx := context.Background()
	local := backupTarget{}
	initial := w.current()
	snap := w.BackupCreate(ctx, local)
	if snap.Error != "" {
		t.Fatal(snap)
	}
	raw, err := os.ReadFile(filepath.Join(filepath.Dir(path), "backups", snap.Name))
	if err != nil || bytes.Contains(raw, []byte("private-")) || bytes.Contains(raw, []byte("indigo")) {
		t.Fatal("credentials exposed or file missing", err)
	}
	if _, ok := decodeBackup(bytes.Replace(raw, []byte("child"), []byte("other"), 1)); ok {
		t.Fatal("accepted damaged archive")
	}
	if _, ok := decodeBackup(bytes.Replace(raw, []byte("hopper/1"), []byte("hopper/9"), 1)); ok {
		t.Fatal("accepted unsupported version")
	}
	if files := w.BackupList(ctx, local); !slices.Equal(files.Names, []string{snap.Name}) {
		t.Fatal(files)
	}
	first := w.BackupPreview(ctx, local, snap.Name)
	if first.Token == "" || first.Tasks != 3 || first.Projects != 2 || first.People != 2 {
		t.Fatal(first)
	}
	if r := w.Save(ctx, draft{Text: "intervening"}, 0); r.Error != "" {
		t.Fatal(r)
	}
	if r := w.BackupRestore(ctx, first.Token); r.Error != "backup.changed" {
		t.Fatal("stale preview", r)
	}
	if err := w.commitRecords(records{}, preferences{Mode: "dark"}, w.ai, true); err != nil {
		t.Fatal(err)
	}
	preview := w.BackupPreview(ctx, local, snap.Name)
	if r := w.BackupRestore(ctx, "wrong"); r.Error != "backup.changed" {
		t.Fatal(r)
	}
	restored := w.BackupRestore(ctx, preview.Token)
	if restored.Error != "" || !slices.Equal(w.current().Tasks, initial.Tasks) || w.prefs.Mode != "dark" || w.ai.Secret != "private-key" {
		t.Fatal(restored, w.current())
	}
	if r := w.BackupRestore(ctx, preview.Token); r.Error != "backup.changed" {
		t.Fatal("replayed", r)
	}
	if w.Close() != nil {
		t.Fatal("close")
	}
	w.database = testDB(t, path, nil)
	if !slices.Equal(w.current().Tasks, initial.Tasks) || len(w.current().Modules["P"]) != 2 {
		t.Fatal("lost on restart")
	}
	safe := w.BackupPreview(ctx, local, restored.Name)
	if safe.Token == "" || safe.Tasks != 0 {
		t.Fatal(safe)
	}
	if r := w.BackupRestore(ctx, safe.Token); r.Error != "" || len(w.current().Tasks) > 0 || len(w.current().Projects) > 0 {
		t.Fatal(r)
	}
	if key := w.BackupRemove(ctx, snap.Name); key != "" {
		t.Fatal(key)
	}
	if w.BackupRemove(ctx, "../active.sqlite3") == "" || w.BackupPreview(ctx, local, "../active.sqlite3").Error == "" {
		t.Fatal("invalid path accepted")
	}
}

func TestBackupRollback(t *testing.T) {
	w, path := backupFixture(t)
	ctx := context.Background()
	local := backupTarget{}
	snap := w.BackupCreate(ctx, local)
	if r := w.Save(ctx, draft{Text: "preserve"}, 0); r.Error != "" {
		t.Fatal(r)
	}
	p := w.BackupPreview(ctx, local, snap.Name)
	disk := w.backups
	w.backups = diskBackups("")
	if r := w.BackupRestore(ctx, p.Token); r.Error != "backup.safetyFailed" || len(w.current().Tasks) != 4 {
		t.Fatal(r)
	}
	w.backups = disk
	p = w.BackupPreview(ctx, local, snap.Name)
	if _, err := w.Exec(`CREATE TRIGGER fail BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT,'rollback'); END;`); err != nil {
		t.Fatal(err)
	}
	if r := w.BackupRestore(ctx, p.Token); r.Error != "storage.writeError" || len(w.current().Tasks) != 4 {
		t.Fatal(r)
	}
	if w.Close() != nil {
		t.Fatal("close")
	}
	d := testDB(t, path, nil)
	if d.current().Tasks[0].Text != "preserve" || len(d.current().People) != 2 {
		t.Fatal("partial replacement")
	}
	for _, depends := range []string{"3", "bad", "42", "-1"} {
		data := d.current()
		data.Tasks = slices.Clone(data.Tasks)
		data.Tasks[1].Depends = depends
		if validRecords(data) {
			t.Fatal("accepted bad prerequisite", depends)
		}
	}
}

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
	for _, addr := range []string{"https://example.org/dav?password=x", "https://user:secret@host/dav", "http://example.org/dav/", "file:///tmp/"} {
		target.Endpoint = addr
		if u, _ := target.collection(); u != nil {
			t.Fatal("accepted address", addr)
		}
	}
}

func TestBackupCancel(t *testing.T) {
	w, _ := backupFixture(t)
	ctx := context.Background()
	target := backupTarget{}
	snap := w.BackupCreate(ctx, target)
	p := w.BackupPreview(ctx, target, snap.Name)
	if p.Token == "" {
		t.Fatal(p)
	}
	w.CancelRestore(ctx, p.Token)
	if r := w.BackupRestore(ctx, p.Token); r.Error != "backup.changed" || len(w.BackupList(ctx, target).Names) != 1 {
		t.Fatal(r)
	}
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
}

func TestBackupIncompleteRecords(t *testing.T) {
	for _, fields := range []string{`{}`, `{"Tasks":null,"Projects":null,"People":null}`, `{"Tasks":null,"Tasks":null,"Projects":null,"People":null,"Modules":null}`} {
		payload := fmt.Sprintf(`{"Format":"hopper/1","Created":"2026-08-04T01:02:03Z","Records":%s}`, fields)
		blob := fmt.Sprintf(`{"Payload":%s,"SHA256":"%s"}`, payload, checksum([]byte(payload)))
		if _, ok := decodeBackup([]byte(blob)); ok {
			t.Errorf("accepted incomplete or ambiguous records %s", fields)
		}
	}
}
