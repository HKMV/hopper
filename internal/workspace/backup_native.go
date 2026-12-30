//go:build !js

package workspace

import (
	"io"
	"os"
	"path/filepath"

	"github.com/nsgo-dev/nsgo/core"
)

type localBackups struct{ dir string }

func newLocalBackups(cx *core.Scope) localBackups {
	return diskBackups(cx.DataDir())
}
func diskBackups(dir string) localBackups {
	if dir != "" {
		return localBackups{filepath.Join(dir, "backups")}
	}
	return localBackups{}
}
func (l localBackups) location() string { return l.dir }
func (l localBackups) list() ([]string, string) {
	entries, err := os.ReadDir(l.dir)
	if os.IsNotExist(err) {
		return nil, ""
	}
	if err != nil {
		return nil, "backup.localError"
	}
	var names []string
	for _, entry := range entries {
		if entry.Type().IsRegular() {
			names = append(names, entry.Name())
		}
	}
	return names, ""
}
func (l localBackups) write(name string, data []byte) string {
	if l.dir == "" || !backupFile.MatchString(name) || os.MkdirAll(l.dir, 0700) != nil {
		return "backup.localError"
	}
	f, err := os.CreateTemp(l.dir, ".hopper-*.tmp")
	if err != nil {
		return "backup.localError"
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err != nil || closeErr != nil || os.Rename(f.Name(), filepath.Join(l.dir, name)) != nil {
		return "backup.localError"
	}
	return ""
}
func (l localBackups) read(name string) ([]byte, string) {
	if l.dir == "" || !backupFile.MatchString(name) {
		return nil, "backup.localError"
	}
	f, err := os.OpenInRoot(l.dir, name)
	if err != nil {
		return nil, "backup.localError"
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, backupLimit+1))
	if err != nil {
		return nil, "backup.localError"
	}
	if len(data) > backupLimit {
		return nil, "backup.large"
	}
	return data, ""
}
func (l localBackups) remove(name string) string {
	if l.dir == "" || !backupFile.MatchString(name) || os.Remove(filepath.Join(l.dir, name)) != nil {
		return "backup.localError"
	}
	return ""
}
