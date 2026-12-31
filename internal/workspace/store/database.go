// Package store manages Hopper SQLite transactions, migrations and platform storage.
package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/ncruces/go-sqlite3/driver"
)

// State is a complete database revision. Secrets are never persisted.
type State struct {
	Data     Records
	Prefs    Preferences
	AI       ModelPreferences
	Revision int64
}

// Connection provides a platform-specific database and its legacy import source.
type Connection struct {
	*sql.DB
	Legacy LegacyReader
	Flush  func() error
}

// Connect opens a single SQLite connection. Initialize before use.
func Connect(path string) (*sql.DB, error) {
	db, err := driver.Open(path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	return db, nil
}

// Load applies migrations and reads the initial snapshot in one transaction.
func Load(db *sql.DB, get LegacyReader, flush func() error) (State, error) {
	var state State
	if err := state.initialize(db, get, flush); err != nil {
		return State{}, err
	}
	return state, nil
}

func (d *State) initialize(db *sql.DB, get LegacyReader, flush func() error) error {
	tx, err := db.Begin()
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
		var r Records
		var p Preferences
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
		if _, err = tx.Exec(aiMigration + splitMigration + sourcePersonMigration); err != nil {
			return err
		}
		if err = writeRecords(tx, Records{}, r); err != nil {
			return err
		}
	case 1:
		if _, err = tx.Exec(`ALTER TABLE settings ADD COLUMN logo TEXT NOT NULL DEFAULT ''; PRAGMA user_version=2;`); err != nil {
			return err
		}
		fallthrough
	case 2:
		if _, err = tx.Exec(aiMigration + splitMigration + sourcePersonMigration); err != nil {
			return err
		}
	case 3:
		if _, err = tx.Exec(splitMigration + sourcePersonMigration); err != nil {
			return err
		}
	case 4:
		if _, err = tx.Exec(sourcePersonMigration); err != nil {
			return err
		}
	case 5:
	default:
		return fmt.Errorf("unsupported SQLite schema %d", version)
	}
	var config string
	if err = tx.QueryRow(`SELECT assistant FROM settings WHERE id=1`).Scan(&config); err != nil {
		return err
	}
	if err = json.Unmarshal([]byte(config), &d.AI); err != nil {
		return err
	}
	p := &d.Prefs
	if err = tx.QueryRow(`SELECT revision,theme,language,mode,no_shortcut,logo FROM settings WHERE id=1`).Scan(&d.Revision, &p.Theme, &p.Language, &p.Mode, &p.NoShortcut, &p.Logo); err != nil {
		return err
	}
	if err = d.loadRecords(tx); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if version < 5 && flush != nil {
		return flush()
	}
	return nil
}

func (d *State) loadRecords(tx *sql.Tx) error {
	rows, err := tx.Query(`SELECT kind,project,name FROM directory ORDER BY position`)
	if err != nil {
		return err
	}
	defer rows.Close()
	r := Records{Modules: make(map[string][]string)}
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
	tasks, err := tx.Query(`SELECT id,body,project,module,owner,source,days,created,plan,done,headline,design,container,parent_id,origin,dependencies,acceptance,reference,source_person FROM tasks ORDER BY position DESC`)
	if err != nil {
		return err
	}
	defer tasks.Close()
	for tasks.Next() {
		var t planner.Task
		var created, plan, done string
		if err = tasks.Scan(&t.ID, &t.Text, &t.Project, &t.Module, &t.Owner, &t.Source, &t.Days, &created, &plan, &done, &t.Headline, &t.Design, &t.Container, &t.ParentID, &t.Origin, &t.Depends, &t.Acceptance, &t.Reference, &t.SourcePerson); err != nil {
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
	d.Data = r
	return tasks.Err()
}

func writeRecords(tx *sql.Tx, old, next Records) error {
	// A new task is prepended, so number from the tail to keep existing positions stable.
	offset := len(next.Tasks) - len(old.Tasks)
	for i, t := range next.Tasks {
		if i >= offset && old.Tasks[i-offset] == t {
			continue
		}
		// source_person was appended by a migration, so it stays the last column
		// of the positional insert and gets an explicit binding in the update.
		query := `INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
		if i >= offset {
			if old.Tasks[i-offset].ID != t.ID {
				return errors.New("unexpected task order")
			}
			query = `UPDATE tasks SET position=?2,body=?3,project=?4,module=?5,owner=?6,source=?7,days=?8,created=?9,plan=?10,done=?11,headline=?12,design=?13,container=?14,parent_id=?15,origin=?16,dependencies=?17,acceptance=?18,reference=?19,source_person=?20 WHERE id=?1`
		}
		if _, err := tx.Exec(query, t.ID, len(next.Tasks)-i, t.Text, t.Project, t.Module, t.Owner, t.Source, t.Days, t.Created.Format(time.RFC3339Nano), t.Plan.Format(time.RFC3339Nano), t.Done.Format(time.RFC3339Nano), t.Headline, t.Design, t.Container, t.ParentID, t.Origin, t.Depends, t.Acceptance, t.Reference, t.SourcePerson); err != nil {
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

// Commit rejects stale revisions and atomically writes settings and task changes.
func Commit(db *sql.DB, old Records, next State, replace bool) error {
	raw, err := json.Marshal(next.AI)
	if err != nil {
		return err
	}
	p := next.Prefs
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.Exec(`UPDATE settings SET revision=revision+1,theme=?,language=?,mode=?,no_shortcut=?,logo=?,assistant=? WHERE revision=?`, p.Theme, p.Language, p.Mode, p.NoShortcut, p.Logo, string(raw), next.Revision)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return errors.New("workspace changed since opening")
	}
	if replace {
		// A restored snapshot may remove tasks and reorder all IDs. Clear both
		// tables inside the revision-checked transaction, never before it.
		if _, err = tx.Exec("DELETE FROM tasks; DELETE FROM directory;"); err != nil {
			return err
		}
		old = Records{}
	}
	if err = writeRecords(tx, old, next.Data); err != nil {
		return err
	}
	return tx.Commit()
}
