package store

import (
	"database/sql"
	"errors"
	"sync"

	"github.com/nsgo-dev/nsgo/core"
)

// Session shares one writer and a read-only snapshot across all workspace features.
// Hold Writer for a complete read-modify-write operation, including revision checks.
type Session struct {
	Writer sync.Mutex
	*sql.DB
	mu    sync.RWMutex
	state State
	err   error
	flush func() error
}

// Open loads the platform database and resolves credentials before publishing it.
func (d *Session) Open(cx *core.Scope, credentials func(ModelPreferences) ModelPreferences) error {
	conn, err := Open(cx)
	if err != nil {
		d.mu.Lock()
		d.err = err
		d.mu.Unlock()
		return err
	}
	return d.Initialize(conn, credentials)
}

// Initialize takes ownership of conn. Credentials are optional and kept in memory.
func (d *Session) Initialize(conn *Connection, credentials func(ModelPreferences) ModelPreferences) error {
	state, err := Load(conn.DB, conn.Legacy, conn.Flush)
	if err != nil {
		conn.Close()
	} else if credentials != nil {
		state.AI = credentials(state.AI)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.err = err
	if err != nil {
		return err
	}
	if d.DB != nil && d.DB != conn.DB {
		d.DB.Close()
	}
	d.DB, d.flush, d.state = conn.DB, conn.Flush, state
	return nil
}

func (d *Session) Snapshot() State {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.state
}

func (d *Session) Current() Records { return d.Snapshot().Data }

func (d *Session) Failed() bool {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.DB == nil || d.err != nil
}

func (d *Session) SaveRecords(data Records) error {
	next := d.Snapshot()
	next.Data = data
	return d.commit(next, false)
}

func (d *Session) SavePreferences(p Preferences) error {
	next := d.Snapshot()
	next.Prefs = p
	return d.commit(next, false)
}

func (d *Session) SaveModel(ai ModelPreferences) error {
	next := d.Snapshot()
	next.AI = ai
	return d.commit(next, false)
}

// Replace restores only the business records, preserving local settings and credentials.
func (d *Session) Replace(data Records) error {
	next := d.Snapshot()
	next.Data = data
	return d.commit(next, true)
}

func (d *Session) commit(next State, replace bool) error {
	if d.err != nil {
		return d.err
	}
	if d.DB == nil {
		return errors.New("workspace has not been loaded")
	}
	if err := Commit(d.DB, d.state.Data, next, replace); err != nil {
		return err
	}
	if d.flush != nil {
		if err := d.flush(); err != nil {
			// A failed browser write leaves the in-memory connection ahead of durable data.
			d.mu.Lock()
			d.err = err
			d.mu.Unlock()
			return err
		}
	}
	next.Revision++
	d.mu.Lock()
	d.state = next
	d.mu.Unlock()
	return nil
}
