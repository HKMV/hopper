//go:build !js

package store

import (
	"errors"
	"os"
	"path/filepath"

	"github.com/nsgo-dev/nsgo/core"
)

func Open(cx *core.Scope) (*Connection, error) {
	dir := cx.DataDir()
	if dir == "" {
		return nil, errors.New("missing application data directory")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	db, err := Connect(filepath.Join(dir, "hopper.sqlite3"))
	if err != nil {
		return nil, err
	}
	return &Connection{DB: db, Legacy: func(key string) (string, bool, error) {
		storage := cx.Storage()
		v, ok := storage.GetItem(key)
		return v, ok, storage.Err()
	}}, nil
}
