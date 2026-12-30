package workspace

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"sync"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/ncruces/go-sqlite3/driver"
)

// The planner reads a snapshot. Publish it only after the transaction is durable.
type database struct {
	ai modelPreferences
	*sql.DB
	mu       sync.RWMutex
	data     records
	prefs    preferences
	revision int64
	err      error
	flush    func() error
}

type legacyReader func(key string) (string, bool, error)

func importValue(get legacyReader, key string, version int, dest any) error {
	raw, found, err := get(key)
	if err != nil || !found {
		return err
	}
	var entry struct {
		Version int
		Value   json.RawMessage
	}
	if err = json.Unmarshal([]byte(raw), &entry); err != nil {
		return err
	}
	if key == "hopper.tasks" && entry.Version < version {
		entry.Value, err = migrateTasks(entry.Version, entry.Value)
		if err != nil {
			return err
		}
	} else if entry.Version != version {
		return fmt.Errorf("unsupported %s version %d", key, entry.Version)
	}
	if string(entry.Value) == "null" {
		return fmt.Errorf("missing %s value", key)
	}
	return json.Unmarshal(entry.Value, dest)
}

const splitMigration = `
ALTER TABLE tasks ADD COLUMN container INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN origin TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN dependencies TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN acceptance TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN reference TEXT NOT NULL DEFAULT '';
PRAGMA user_version=4;`

const aiMigration = `
ALTER TABLE settings ADD COLUMN assistant TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN headline TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN design TEXT NOT NULL DEFAULT '';
PRAGMA user_version=3;`

const schema = `
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER,logo TEXT NOT NULL DEFAULT '');
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT);
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=2;`

func connect(path string) (*database, error) {
	db, err := driver.Open(path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	return &database{DB: db}, nil
}

func (d *database) initialize(get legacyReader) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var version int
	if err = tx.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	switch version {
	case 0:
		var r records
		var p preferences
		if err = importValue(get, "hopper.tasks", 3, &r); err != nil {
			return err
		}
		if err = importValue(get, "hopper.preferences", 1, &p); err != nil {
			return err
		}
		if _, err = tx.Exec(schema); err != nil {
			return err
		}
		if _, err = tx.Exec(`INSERT INTO settings VALUES(1,0,?,?,?,?,?)`, p.Theme, p.Language, p.Mode, p.NoShortcut, p.Logo); err != nil {
			return err
		}
		if _, err = tx.Exec(aiMigration + splitMigration); err != nil {
			return err
		}
		if err = writeRecords(tx, records{}, r); err != nil {
			return err
		}
	case 1:
		if _, err = tx.Exec(`ALTER TABLE settings ADD COLUMN logo TEXT NOT NULL DEFAULT ''; PRAGMA user_version=2;`); err != nil {
			return err
		}
		fallthrough
	case 2:
		if _, err = tx.Exec(aiMigration + splitMigration); err != nil {
			return err
		}
	case 3:
		if _, err = tx.Exec(splitMigration); err != nil {
			return err
		}
	case 4:
	default:
		return fmt.Errorf("unsupported SQLite schema %d", version)
	}
	var config string
	if err = tx.QueryRow(`SELECT assistant FROM settings WHERE id=1`).Scan(&config); err != nil {
		return err
	}
	if err = json.Unmarshal([]byte(config), &d.ai); err != nil {
		return err
	}
	p := &d.prefs
	if err = tx.QueryRow(`SELECT revision,theme,language,mode,no_shortcut,logo FROM settings WHERE id=1`).Scan(&d.revision, &p.Theme, &p.Language, &p.Mode, &p.NoShortcut, &p.Logo); err != nil {
		return err
	}
	if err = d.loadRecords(tx); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if version < 4 && d.flush != nil {
		return d.flush()
	}
	return nil
}

func (d *database) loadRecords(tx *sql.Tx) error {
	rows, err := tx.Query(`SELECT kind,project,name FROM directory ORDER BY position`)
	if err != nil {
		return err
	}
	defer rows.Close()
	r := records{Modules: make(map[string][]string)}
	for rows.Next() {
		var kind, project, name string
		if err = rows.Scan(&kind, &project, &name); err != nil {
			return err
		}
		switch kind {
		case "project":
			r.Projects = append(r.Projects, name)
		case "person":
			r.People = append(r.People, name)
		case "module":
			r.Modules[project] = append(r.Modules[project], name)
		default:
			return errors.New("unknown directory kind")
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	tasks, err := tx.Query(`SELECT id,body,project,module,owner,source,days,created,plan,done,headline,design,container,parent_id,origin,dependencies,acceptance,reference FROM tasks ORDER BY position DESC`)
	if err != nil {
		return err
	}
	defer tasks.Close()
	for tasks.Next() {
		var t planner.Task
		var created, plan, done string
		if err = tasks.Scan(&t.ID, &t.Text, &t.Project, &t.Module, &t.Owner, &t.Source, &t.Days, &created, &plan, &done, &t.Headline, &t.Design, &t.Container, &t.ParentID, &t.Origin, &t.Depends, &t.Acceptance, &t.Reference); err != nil {
			return err
		}
		if t.Created, err = time.Parse(time.RFC3339Nano, created); err != nil {
			return err
		}
		if t.Plan, err = time.Parse(time.RFC3339Nano, plan); err != nil {
			return err
		}
		if t.Done, err = time.Parse(time.RFC3339Nano, done); err != nil {
			return err
		}
		r.Tasks = append(r.Tasks, t)
	}
	d.data = r
	return tasks.Err()
}

func writeRecords(tx *sql.Tx, old, next records) error {
	// A new task is prepended, so number from the tail to keep existing positions stable.
	offset := len(next.Tasks) - len(old.Tasks)
	for i, t := range next.Tasks {
		if i >= offset && old.Tasks[i-offset] == t {
			continue
		}
		query := `INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
		if i >= offset {
			if old.Tasks[i-offset].ID != t.ID {
				return errors.New("unexpected task order")
			}
			query = `UPDATE tasks SET position=?2,body=?3,project=?4,module=?5,owner=?6,source=?7,days=?8,created=?9,plan=?10,done=?11,headline=?12,design=?13,container=?14,parent_id=?15,origin=?16,dependencies=?17,acceptance=?18,reference=?19 WHERE id=?1`
		}
		if _, err := tx.Exec(query, t.ID, len(next.Tasks)-i, t.Text, t.Project, t.Module, t.Owner, t.Source, t.Days, t.Created.Format(time.RFC3339Nano), t.Plan.Format(time.RFC3339Nano), t.Done.Format(time.RFC3339Nano), t.Headline, t.Design, t.Container, t.ParentID, t.Origin, t.Depends, t.Acceptance, t.Reference); err != nil {
			return err
		}
	}
	if slices.Equal(old.Projects, next.Projects) && slices.Equal(old.People, next.People) && maps.EqualFunc(old.Modules, next.Modules, slices.Equal[[]string]) {
		return nil
	}
	if _, err := tx.Exec("DELETE FROM directory"); err != nil {
		return err
	}
	add := func(kind, project string, names []string) error {
		for i, name := range names {
			if _, err := tx.Exec(`INSERT INTO directory VALUES(?,?,?,?)`, kind, project, name, i); err != nil {
				return err
			}
		}
		return nil
	}
	if err := add("project", "", next.Projects); err != nil {
		return err
	}
	if err := add("person", "", next.People); err != nil {
		return err
	}
	for project, names := range next.Modules {
		if err := add("module", project, names); err != nil {
			return err
		}
	}
	return nil
}

func (d *database) save(data records, p preferences) error {
	return d.saveAll(data, p, d.ai)
}

func (d *database) saveAll(data records, p preferences, ai modelPreferences) error {
	return d.commitRecords(data, p, ai, false)
}

func (d *database) commitRecords(data records, p preferences, ai modelPreferences, replace bool) error {
	raw, err := json.Marshal(ai)
	if err != nil {
		return err
	}
	if d.err != nil {
		return d.err
	}
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.Exec(`UPDATE settings SET revision=revision+1,theme=?,language=?,mode=?,no_shortcut=?,logo=?,assistant=? WHERE revision=?`, p.Theme, p.Language, p.Mode, p.NoShortcut, p.Logo, string(raw), d.revision)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("workspace changed since opening")
	}
	old := d.data
	if replace {
		// A restored snapshot may remove tasks and reorder all IDs. Clear both
		// tables inside the revision-checked transaction, never before it.
		if _, err = tx.Exec("DELETE FROM tasks; DELETE FROM directory;"); err != nil {
			return err
		}
		old = records{}
	}
	if err = writeRecords(tx, old, data); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if d.flush != nil {
		if err = d.flush(); err != nil {
			// A failed browser write leaves the in-memory connection ahead of durable data.
			d.mu.Lock()
			d.err = err
			d.mu.Unlock()
			return err
		}
	}
	d.revision++
	d.mu.Lock()
	d.data, d.prefs, d.ai = data, p, ai
	d.mu.Unlock()
	return nil
}

func (d *database) savePreferences(p preferences) error { return d.save(d.data, p) }
func (d *database) saveRecords(r records) error         { return d.save(r, d.prefs) }

func (d *database) current() records {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.data
}
func (d *database) failed() bool {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.err != nil
}
