package workspace

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func testDB(t *testing.T, path string, get legacyReader) *database {
	t.Helper()
	d, err := connect(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	if err = d.initialize(get); err != nil {
		t.Fatal(err)
	}
	return d
}

func TestSQLiteUpgradeAndRestart(t *testing.T) {
	stamp := time.Date(2026, 12, 31, 23, 59, 57, 123, time.UTC)
	tasks := []planner.Task{{ID: 4, Text: "订单\n原文", Source: "浏览器", Project: "A", Module: "同名", Owner: "林", Days: 0.5, Created: stamp, Plan: stamp, Done: stamp.Add(time.Hour)}, {ID: 8, Text: "未安排", Created: stamp}}
	prefs := preferences{Theme: "indigo", Language: "en", Mode: "dark", NoShortcut: true}
	for _, v := range []int{1, 2, 3} {
		t.Run(string(rune('0'+v)), func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "需求 SQLite.db")
			old := records{Tasks: tasks, Projects: []string{"B", "A"}, People: []string{"空闲", "林"}}
			if v == 3 {
				old.Modules = map[string][]string{"A": {"同名", "备用"}, "B": {"同名"}}
			}
			var value any = old
			if v == 1 {
				value = tasks
			}
			get := func(key string) (string, bool, error) {
				version, body := v, value
				if key == "hopper.preferences" {
					version, body = 1, prefs
				}
				b, err := json.Marshal(map[string]any{"version": version, "value": body})
				return string(b), true, err
			}
			d := testDB(t, path, get)
			if !reflect.DeepEqual(d.data.Tasks, tasks) || d.prefs != prefs || len(d.data.Modules["A"]) == 0 {
				t.Fatalf("import: %+v %+v", d.data, d.prefs)
			}
			if v == 3 && !reflect.DeepEqual(d.data, old) {
				t.Fatalf("directories lost: %+v", d.data)
			}
			next, key := d.data.changeName("project", "", "A", "C", false)
			if key != "" {
				t.Fatal(key)
			}
			next.Tasks = append([]planner.Task{{ID: 9, Text: "新建"}}, next.Tasks...)
			if err := d.saveRecords(next); err != nil {
				t.Fatal(err)
			}
			if err := d.savePreferences(preferences{Theme: "teal", Logo: "graphite"}); err != nil {
				t.Fatal(err)
			}
			if err := d.Close(); err != nil {
				t.Fatal(err)
			}
			b, err := os.ReadFile(path)
			if err != nil || len(b) < 100 || string(b[:16]) != "SQLite format 3\x00" {
				t.Fatalf("invalid file: %v", err)
			}
			t.Logf("SQLite file %d bytes", len(b))
			reopened := testDB(t, path, func(string) (string, bool, error) { t.Fatal("import ran twice"); return "", false, nil })
			if !reflect.DeepEqual(reopened.data, next) || reopened.prefs != (preferences{Theme: "teal", Logo: "graphite"}) {
				t.Fatalf("restart: %+v %+v", reopened.data, reopened.prefs)
			}
		})
	}
}

func TestSQLiteRollbackAndRetry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	get := func(string) (string, bool, error) { return "", false, nil }
	for _, raw := range []string{`{`, `{"version":4,"value":{}}`, `{"version":3,"value":{"Tasks":[{"ID":1},{"ID":1}]}}`} {
		d, err := connect(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = d.initialize(func(string) (string, bool, error) { return raw, true, nil }); err == nil {
			t.Fatal("accepted broken import")
		}
		d.Close()
	}
	d := testDB(t, path, get)
	other := testDB(t, path, get)
	if err := d.saveRecords(records{Projects: []string{"A", "A"}}); err == nil || len(d.data.Projects) != 0 {
		t.Fatal("invalid write published")
	}
	if err := d.saveRecords(records{Projects: []string{"B"}}); err != nil {
		t.Fatal(err)
	}
	if other.saveRecords(records{}) == nil {
		t.Fatal("stale write succeeded")
	}
	d.flush = func() error { return errors.New("quota") }
	if d.savePreferences(preferences{Mode: "dark"}) == nil || d.prefs.Mode != "" || d.err == nil {
		t.Fatal("failed flush published")
	}
}

func TestSQLiteLogoUpgrade(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v1.db")
	d, err := connect(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = d.Exec(`
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER);
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT);
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=1;INSERT INTO settings VALUES(1,7,'indigo','en','dark',1);`); err != nil {
		t.Fatal(err)
	}
	if err = d.Close(); err != nil {
		t.Fatal(err)
	}
	old := preferences{Theme: "indigo", Language: "en", Mode: "dark", NoShortcut: true}
	upgraded := testDB(t, path, nil)
	if upgraded.prefs != old || upgraded.revision != 7 {
		t.Fatalf("upgrade: %+v", upgraded.prefs)
	}
	if err = upgraded.savePreferences(preferences{Logo: "coral"}); err != nil {
		t.Fatal(err)
	}
	if err = upgraded.savePreferences(old); err != nil {
		t.Fatal(err)
	}
	upgraded.Close()
	if restored := testDB(t, path, nil); restored.prefs != old {
		t.Fatalf("reset: %+v", restored.prefs)
	}
}

func TestDesignAndPreferencesRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "studio.db")
	db := testDB(t, path, func(string) (string, bool, error) { return "", false, nil })
	config := modelPreferences{Enabled: true, Endpoint: "https://models.invalid/v1", Models: []string{"m1", "m2"}, Model: "m2", Secret: "test-secret"}
	task := planner.Task{ID: 1, Text: "Raw selection", Headline: "Short title", Design: `{"requirements":{"body":"draft","approved":"v1"}}`, Created: time.Now()}
	if err := db.saveAll(records{Tasks: []planner.Task{task}}, db.prefs, config); err != nil {
		t.Fatal(err)
	}
	var stored string
	if err := db.QueryRow(`SELECT assistant FROM settings WHERE id=1`).Scan(&stored); err != nil || strings.Contains(stored, config.Secret) {
		t.Fatal("secret reached sqlite or config unreadable", err)
	}
	db.Close()
	restored := testDB(t, path, nil)
	config.Secret = ""
	if !reflect.DeepEqual(restored.ai, config) || len(restored.data.Tasks) != 1 {
		t.Fatal("restore lost configuration or task")
	}
	got := restored.data.Tasks[0]
	if got.Design != task.Design || got.Text != task.Text || got.Title() != task.Headline {
		t.Fatal("design, text or title changed after restart")
	}
}
