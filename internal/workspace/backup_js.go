//go:build js

package workspace

import (
	"strings"

	"github.com/nsgo-dev/nsgo/core"
)

// app/nsgo.yaml selects IndexedDB. Keep each snapshot in its own entry so a
// restore never depends on the SQLite image it is about to replace.
const archivePrefix = "hopper.backup.v1."

type localBackups struct{ store core.Storage }

func newLocalBackups(cx *core.Scope) localBackups { return localBackups{cx.Storage()} }
func (l localBackups) metadata() backupMetadata   { return l.store }
func (localBackups) location() string             { return "IndexedDB" }
func (l localBackups) list() ([]string, string) {
	var names []string
	for _, key := range l.store.Keys() {
		if name, ok := strings.CutPrefix(key, archivePrefix); ok {
			names = append(names, name)
		}
	}
	// Err may still describe a failed write. Keep existing entries available
	// for removal when the user needs to recover space after a quota error.
	if len(names) == 0 && l.store.Err() != nil {
		return nil, "backup.localError"
	}
	return names, ""
}
func (l localBackups) write(name string, data []byte) string {
	if l.store.SetItem(archivePrefix+name, string(data)) != nil {
		return "backup.localError"
	}
	return ""
}
func (l localBackups) read(name string) ([]byte, string) {
	text, ok := l.store.GetItem(archivePrefix + name)
	if !ok {
		return nil, "backup.localError"
	}
	if len(text) > backupLimit {
		return nil, "backup.large"
	}
	return []byte(text), ""
}
func (l localBackups) remove(name string) string {
	l.store.RemoveItem(archivePrefix + name)
	if l.store.Err() != nil {
		return "backup.localError"
	}
	return ""
}
