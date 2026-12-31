package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
)

func testDB(t *testing.T, path string, get LegacyReader) *Session {
	t.Helper()
	db, err := Connect(path)
	if err != nil {
		t.Fatal(err)
	}
	d := new(Session)
	t.Cleanup(func() { db.Close() })
	if err = d.Initialize(&Connection{DB: db, Legacy: get}, nil); err != nil {
		t.Fatal(err)
	}
	return d
}

func TestSessionBeforeLoad(t *testing.T) {
	var db Session
	if !db.Failed() || db.SaveRecords(Records{Projects: []string{"P"}}) == nil {
		t.Fatal("unloaded session accepted a write")
	}
	if state := db.Snapshot(); state.Revision != 0 || len(state.Data.Projects) != 0 {
		t.Fatal("unloaded session published a change")
	}
}

func TestSQLiteUpgradeAndRestart(t *testing.T) {
	stamp := time.Date(2026, 12, 31, 23, 59, 57, 123, time.UTC)
	tasks := []planner.Task{{ID: 4, Text: "订单\n原文", Source: "浏览器", Project: "A", Module: "同名", Owner: "林", Days: 0.5, Created: stamp, Plan: stamp, Done: stamp.Add(time.Hour)}, {ID: 8, Text: "未安排", Created: stamp}}
	prefs := Preferences{Theme: "indigo", Language: "en", Mode: "dark", NoShortcut: true}
	for _, v := range []int{1, 2, 3} {
		t.Run(string(rune('0'+v)), func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "需求 SQLite.db")
			old := Records{Tasks: tasks, Projects: []string{"B", "A"}, People: []string{"空闲", "林"}}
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
			if !reflect.DeepEqual(d.state.Data.Tasks, tasks) || d.state.Prefs != prefs || len(d.state.Data.Modules["A"]) == 0 {
				t.Fatalf("import: %+v %+v", d.state.Data, d.state.Prefs)
			}
			if v == 3 && !reflect.DeepEqual(d.state.Data, old) {
				t.Fatalf("directories lost: %+v", d.state.Data)
			}
			next, key := d.state.Data.ChangeName("project", "", "A", "C", false)
			if key != "" {
				t.Fatal(key)
			}
			next.Tasks = append([]planner.Task{{ID: 9, Text: "新建"}}, next.Tasks...)
			if err := d.SaveRecords(next); err != nil {
				t.Fatal(err)
			}
			if err := d.SavePreferences(Preferences{Theme: "teal", Logo: "graphite"}); err != nil {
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
			if !reflect.DeepEqual(reopened.state.Data, next) || reopened.state.Prefs != (Preferences{Theme: "teal", Logo: "graphite"}) {
				t.Fatalf("restart: %+v %+v", reopened.state.Data, reopened.state.Prefs)
			}
		})
	}
}

func TestSourcePersonUpgrade(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v4.db")
	stamp := "2026-12-10T00:00:00Z"
	db, err := Connect(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER,logo TEXT NOT NULL DEFAULT '',assistant TEXT NOT NULL DEFAULT '{}');
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT,headline TEXT NOT NULL DEFAULT '',design TEXT NOT NULL DEFAULT '',container INTEGER NOT NULL DEFAULT 0,parent_id INTEGER NOT NULL DEFAULT 0,origin TEXT NOT NULL DEFAULT '',dependencies TEXT NOT NULL DEFAULT '',acceptance TEXT NOT NULL DEFAULT '',reference TEXT NOT NULL DEFAULT '');
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=4;INSERT INTO settings(id,revision,theme,language,mode,no_shortcut) VALUES(1,7,'indigo','en','dark',1);
INSERT INTO tasks(id,position,body,project,module,owner,source,days,created,plan,done,headline,design) VALUES(12,0,'原始文字','P','M','林川','记事本',1.5,'` + stamp + `','` + stamp + `','` + stamp + `','库存','{"revision":2}');`); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	upgraded := testDB(t, path, nil)
	var version int
	if err = upgraded.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != 5 {
		t.Fatalf("upgrade version %d %v", version, err)
	}
	old := slices.Clone(upgraded.state.Data.Tasks)
	if len(old) != 1 || old[0].SourcePerson != "" || old[0].Source != "记事本" || old[0].Headline != "库存" || old[0].Days != 1.5 || upgraded.state.Revision != 7 {
		t.Fatalf("existing row: %+v", old)
	}
	old[0].SourcePerson = "苏晓"
	if err = upgraded.SaveRecords(Records{Tasks: old}); err != nil {
		t.Fatal(err)
	}
	if err = upgraded.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := testDB(t, path, func(string) (string, bool, error) { t.Fatal("import ran twice"); return "", false, nil })
	if got := reopened.state.Data.Tasks; len(got) != 1 || got[0].SourcePerson != "苏晓" || got[0].Source != "记事本" || got[0].Text != "原始文字" {
		t.Fatalf("restart: %+v", got)
	}
}

func TestSQLiteRollbackAndRetry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	get := func(string) (string, bool, error) { return "", false, nil }
	for _, raw := range []string{`{`, `{"version":4,"value":{}}`, `{"version":3,"value":{"Tasks":[{"ID":1},{"ID":1}]}}`} {
		db, err := Connect(path)
		if err != nil {
			t.Fatal(err)
		}
		d := new(Session)
		if err = d.Initialize(&Connection{DB: db, Legacy: func(string) (string, bool, error) { return raw, true, nil }}, nil); err == nil {
			t.Fatal("accepted broken import")
		}
	}
	d := testDB(t, path, get)
	other := testDB(t, path, get)
	if err := d.SaveRecords(Records{Projects: []string{"A", "A"}}); err == nil || len(d.state.Data.Projects) != 0 {
		t.Fatal("invalid write published")
	}
	if err := d.SaveRecords(Records{Projects: []string{"B"}}); err != nil {
		t.Fatal(err)
	}
	if other.SaveRecords(Records{}) == nil {
		t.Fatal("stale write succeeded")
	}
	d.flush = func() error { return errors.New("quota") }
	if d.SavePreferences(Preferences{Mode: "dark"}) == nil || d.state.Prefs.Mode != "" || d.err == nil {
		t.Fatal("failed flush published")
	}
}

func TestSQLiteLogoUpgrade(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v1.db")
	db, err := Connect(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER);
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT);
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=1;INSERT INTO settings VALUES(1,7,'indigo','en','dark',1);`); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	old := Preferences{Theme: "indigo", Language: "en", Mode: "dark", NoShortcut: true}
	upgraded := testDB(t, path, nil)
	if upgraded.state.Prefs != old || upgraded.state.Revision != 7 {
		t.Fatalf("upgrade: %+v", upgraded.state.Prefs)
	}
	if err = upgraded.SavePreferences(Preferences{Logo: "coral"}); err != nil {
		t.Fatal(err)
	}
	if err = upgraded.SavePreferences(old); err != nil {
		t.Fatal(err)
	}
	upgraded.Close()
	if restored := testDB(t, path, nil); restored.state.Prefs != old {
		t.Fatalf("reset: %+v", restored.state.Prefs)
	}
}

func TestDesignAndPreferencesRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "studio.db")
	db := testDB(t, path, func(string) (string, bool, error) { return "", false, nil })
	config := ModelPreferences{Enabled: true, Endpoint: "https://models.invalid/v1", Models: []string{"m1", "m2"}, Model: "m2", Secret: "test-secret"}
	task := planner.Task{ID: 1, Text: "Raw selection", Headline: "Short title", Design: `{"requirements":{"body":"draft","approved":"v1"}}`, Created: time.Now()}
	if err := db.commit(State{Data: Records{Tasks: []planner.Task{task}}, Prefs: db.state.Prefs, AI: config, Revision: db.state.Revision}, false); err != nil {
		t.Fatal(err)
	}
	var stored string
	if err := db.QueryRow(`SELECT assistant FROM settings WHERE id=1`).Scan(&stored); err != nil || strings.Contains(stored, config.Secret) {
		t.Fatal("secret reached sqlite or config unreadable", err)
	}
	db.Close()
	restored := testDB(t, path, nil)
	config.Secret = ""
	if !reflect.DeepEqual(restored.state.AI, config) || len(restored.state.Data.Tasks) != 1 {
		t.Fatal("restore lost configuration or task")
	}
	got := restored.state.Data.Tasks[0]
	if got.Design != task.Design || got.Text != task.Text || got.Title() != task.Headline {
		t.Fatal("design, text or title changed after restart")
	}
}
