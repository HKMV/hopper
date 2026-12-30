//go:build !js

package backup

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/tasks"
	"github.com/HKMV/hopper/internal/workspace/testdb"
)

func backupFixture(t *testing.T) (*Backups, string) {
	t.Helper()
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "active.sqlite3")
	d := testdb.Open(t, dbPath, testdb.Empty)
	stamp := time.Date(2026, 8, 4, 0, 0, 0, 0, time.UTC)
	initial := store.Records{Tasks: []planner.Task{
		{ID: 3, Text: "child", ParentID: 1, Depends: "2", Days: 1.5, Owner: "A", Created: stamp, Plan: stamp},
		{ID: 1, Container: true, Text: "parent & source", Design: `{"ui":{"body":"draft"}}`, Project: "P", Module: "M", Created: stamp},
		{ID: 2, Text: "other", Created: stamp},
	}, Projects: []string{"P", "Empty"}, People: []string{"A", "B"}, Modules: map[string][]string{"P": {"M", "N"}}}
	if err := d.SaveRecords(initial); err != nil {
		t.Fatal(err)
	}
	if err := d.SavePreferences(store.Preferences{Theme: "indigo"}); err != nil {
		t.Fatal(err)
	}
	if err := d.SaveModel(store.ModelPreferences{Endpoint: "private-endpoint", Secret: "private-key"}); err != nil {
		t.Fatal(err)
	}
	return New(d, Disk(dir)), dbPath
}

func TestBackupRoundTrip(t *testing.T) {
	w, path := backupFixture(t)
	ctx := context.Background()
	local := backupTarget{}
	initial := w.db.Current()
	snap := w.BackupCreate(ctx, local)
	if snap.Error != "" {
		t.Fatal(snap)
	}
	raw, err := os.ReadFile(filepath.Join(filepath.Dir(path), "backups", snap.Name))
	if err != nil || bytes.Contains(raw, []byte("private-")) || bytes.Contains(raw, []byte("indigo")) {
		t.Fatal("credentials exposed or file missing", err)
	}
	if _, ok := Decode(bytes.Replace(raw, []byte("child"), []byte("other"), 1)); ok {
		t.Fatal("accepted damaged archive")
	}
	if _, ok := Decode(bytes.Replace(raw, []byte("hopper/1"), []byte("hopper/9"), 1)); ok {
		t.Fatal("accepted unsupported version")
	}
	if files := w.BackupList(ctx, local); !slices.Equal(files.Names, []string{snap.Name}) {
		t.Fatal(files)
	}
	first := w.BackupPreview(ctx, local, snap.Name)
	if first.Token == "" || first.Tasks != 3 || first.Projects != 2 || first.People != 2 {
		t.Fatal(first)
	}
	if r := tasks.New(w.db, nil).Save(ctx, tasks.Draft{Text: "intervening"}, 0); r.Error != "" {
		t.Fatal(r)
	}
	if r := w.BackupRestore(ctx, first.Token); r.Error != "backup.changed" {
		t.Fatal("stale preview", r)
	}
	if err := w.db.SavePreferences(store.Preferences{Mode: "dark"}); err != nil {
		t.Fatal(err)
	}
	if err := w.db.Replace(store.Records{}); err != nil {
		t.Fatal(err)
	}
	preview := w.BackupPreview(ctx, local, snap.Name)
	if r := w.BackupRestore(ctx, "wrong"); r.Error != "backup.changed" {
		t.Fatal(r)
	}
	restored := w.BackupRestore(ctx, preview.Token)
	if restored.Error != "" || !slices.Equal(w.db.Current().Tasks, initial.Tasks) || w.db.Snapshot().Prefs.Mode != "dark" || w.db.Snapshot().AI.Secret != "private-key" {
		t.Fatal(restored, w.db.Current())
	}
	if r := w.BackupRestore(ctx, preview.Token); r.Error != "backup.changed" {
		t.Fatal("replayed", r)
	}
	if w.db.Close() != nil {
		t.Fatal("close")
	}
	w.db = testdb.Open(t, path, nil)
	if !slices.Equal(w.db.Current().Tasks, initial.Tasks) || len(w.db.Current().Modules["P"]) != 2 {
		t.Fatal("lost on restart")
	}
	safe := w.BackupPreview(ctx, local, restored.Name)
	if safe.Token == "" || safe.Tasks != 0 {
		t.Fatal(safe)
	}
	if r := w.BackupRestore(ctx, safe.Token); r.Error != "" || len(w.db.Current().Tasks) > 0 || len(w.db.Current().Projects) > 0 {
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
	if r := tasks.New(w.db, nil).Save(ctx, tasks.Draft{Text: "preserve"}, 0); r.Error != "" {
		t.Fatal(r)
	}
	p := w.BackupPreview(ctx, local, snap.Name)
	disk := w.local
	w.local = Disk("")
	if r := w.BackupRestore(ctx, p.Token); r.Error != "backup.safetyFailed" || len(w.db.Current().Tasks) != 4 {
		t.Fatal(r)
	}
	w.local = disk
	p = w.BackupPreview(ctx, local, snap.Name)
	if _, err := w.db.Exec(`CREATE TRIGGER fail BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT,'rollback'); END;`); err != nil {
		t.Fatal(err)
	}
	if r := w.BackupRestore(ctx, p.Token); r.Error != "storage.writeError" || len(w.db.Current().Tasks) != 4 {
		t.Fatal(r)
	}
	if w.db.Close() != nil {
		t.Fatal("close")
	}
	d := testdb.Open(t, path, nil)
	if d.Current().Tasks[0].Text != "preserve" || len(d.Current().People) != 2 {
		t.Fatal("partial replacement")
	}
	for _, depends := range []string{"3", "bad", "42", "-1"} {
		data := d.Current()
		data.Tasks = slices.Clone(data.Tasks)
		data.Tasks[1].Depends = depends
		if Valid(data) {
			t.Fatal("accepted bad prerequisite", depends)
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
}
