//go:build !js

package workspace

import (
	"errors"
	"os"
	"path/filepath"

	"github.com/nsgo-dev/nsgo/core"
)

func openDatabase(cx *core.Scope) (*database, error) {
	dir := cx.DataDir()
	if dir == "" {
		return nil, errors.New("missing application data directory")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	d, err := connect(filepath.Join(dir, "hopper.sqlite3"))
	if err != nil {
		return nil, err
	}
	err = d.initialize(func(key string) (string, bool, error) {
		storage := cx.Storage()
		v, ok := storage.GetItem(key)
		return v, ok, storage.Err()
	})
	if err != nil {
		d.Close()
		return nil, err
	}
	return d, nil
}
