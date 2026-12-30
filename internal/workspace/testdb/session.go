// Package testdb provides isolated SQLite sessions for workspace integration tests.
package testdb

import (
	"testing"

	"github.com/HKMV/hopper/internal/workspace/store"
)

// Open opens a private SQLite database and closes it when the test ends.
func Open(t *testing.T, path string, get store.LegacyReader) *store.Session {
	t.Helper()
	db, err := store.Connect(path)
	if err != nil {
		t.Fatal(err)
	}
	s := new(store.Session)
	if err = s.Initialize(&store.Connection{DB: db, Legacy: get}, nil); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return s
}

func Empty(string) (string, bool, error) { return "", false, nil }

// Seed supplies an in-memory workspace for tests that need real transactions.
func Seed(t *testing.T, data store.Records) *store.Session {
	t.Helper()
	s := Open(t, ":memory:", Empty)
	if err := s.SaveRecords(data); err != nil {
		t.Fatal(err)
	}
	return s
}
