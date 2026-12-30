//go:build !js

package workspace

import (
	"context"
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

func TestBackupScheduleRetention(t *testing.T) {
	w, _ := backupFixture(t)
	ctx := context.Background()
	now := time.Now().Truncate(time.Second)
	if r := w.runBackupSchedule(now); r.Error != "" || r.Name != "" {
		t.Fatalf("schedule enabled by default: %+v", r)
	}
	if r := w.SetBackupSchedule(ctx, 1, 1); r.Error == "" {
		t.Fatal("accepted unsupported policy")
	}
	if r := w.SetBackupSchedule(ctx, 6, 3); r.Error != "" {
		t.Fatal(r)
	}
	manual := w.BackupCreate(ctx, backupTarget{})
	preview := w.BackupPreview(ctx, backupTarget{}, manual.Name)
	if preview.Token == "" || len(preview.Changes) != 0 {
		t.Fatal(preview)
	}
	safety := w.BackupRestore(ctx, preview.Token)
	if safety.Name == "" {
		t.Fatal(safety)
	}
	path := func(name string) string { return filepath.Join(w.backups.dir, name) }
	imported := strings.TrimSuffix(archiveName(now), ".json") + "-auto.json"
	if err := os.WriteFile(path(imported), []byte("user file"), 0600); err != nil {
		t.Fatal(err)
	}
	var snapshots []string
	for i := 0; i < 5; i++ {
		due := now.Add(time.Duration(6*i) * time.Hour)
		res := w.runBackupSchedule(due)
		if res.Error != "" || res.PolicyError != "" || res.Name == "" {
			t.Fatal(res)
		}
		snapshots = append(snapshots, res.Name)
		if i == 0 {
			if err := os.WriteFile(path(res.Name), []byte("new contents"), 0600); err != nil {
				t.Fatal(err)
			}
		}
		if r := w.runBackupSchedule(due.Add(time.Minute)); r.Name != "" {
			t.Fatal("repeated backup", r)
		}
	}
	list := w.BackupList(ctx, backupTarget{})
	if list.Last == "" || list.Safety != safety.Name || list.Hours != 6 || list.Keep != 3 || len(list.Names) != 7 || slices.Contains(list.Names, snapshots[1]) {
		t.Fatalf("bad retention: %+v", list)
	}
	for _, name := range []string{manual.Name, safety.Name, imported, snapshots[0], snapshots[2], snapshots[3], snapshots[4]} {
		if !slices.Contains(list.Names, name) {
			t.Errorf("missing %s", name)
		}
	}
	if r := w.SetBackupSchedule(ctx, 0, 0); r.Error != "" {
		t.Fatal(r)
	}
	if r := w.runBackupSchedule(now.AddDate(0, 1, 0)); r.Name != "" {
		t.Fatalf("disabled schedule wrote %+v", r)
	}
}
func TestBackupPreviewChanges(t *testing.T) {
	w, _ := backupFixture(t)
	before := w.current()
	after := before
	after.Tasks = slices.Clone(before.Tasks)
	after.Tasks[0].Text = "shifted"
	after.Tasks[1].Created = after.Tasks[1].Created.In(time.FixedZone("test", 3600))
	after.Tasks[2] = planner.Task{ID: 9, Text: "new"}
	after.Projects = []string{"P", "New"}
	after.People = []string{"A"}
	after.Modules = map[string][]string{"P": {"M"}}
	diff := compareBackup(before, after)
	if diff.Added != 1 || diff.Removed != 1 || diff.Changed != 1 || len(diff.Changes) != 7 || diff.BeforePeople != 2 || diff.People != 1 {
		t.Fatal(diff)
	}
	for _, entry := range []backupChange{{"task", "change", "#3 child → shifted"}, {"task", "add", "#9 new"}, {"task", "remove", "#2 other"}, {"module", "remove", "P / N"}, {"person", "remove", "B"}, {"project", "add", "New"}, {"project", "remove", "Empty"}} {
		if !slices.Contains(diff.Changes, entry) {
			t.Error("missing", entry)
		}
	}
}
func TestBackupWebDAVDiagnostics(t *testing.T) {
	for code, key := range map[int]string{405: "backupNext.method", 429: "backupNext.busy", 504: "backupNext.timeout"} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) }))
		target := backupTarget{Remote: true, Endpoint: server.URL}
		_, problem := target.list(context.Background())
		server.Close()
		if problem != key {
			t.Errorf("%d: %q", code, problem)
		}
	}
}
