package backup

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

const backupLimit = 32 << 20
const backupFormat = "hopper/1"
const backupStamp = "20060102T150405.000Z"

var backupFile = regexp.MustCompile(`^hopper-([0-9]{8}T[0-9]{6}\.[0-9]{3}Z)-[0-9a-f]{16}(-auto|-safety)?\.json$`)

// Share only business records. Never serialize the SQLite image, endpoint,
// credentials, device preferences or editor/report drafts into a backup.
type Archive struct {
	Format  string
	Created time.Time
	Records *store.Records
}

type envelope struct {
	Payload json.RawMessage
	SHA256  string
}

func ArchiveName(now time.Time) string {
	var id [8]byte
	rand.Read(id[:])
	return fmt.Sprintf("hopper-%s-%x.json", now.UTC().Format(backupStamp), id)
}

func checksum(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

func encodeBackup(data store.Records, now time.Time) ([]byte, string) {
	if !Valid(data) {
		return nil, "backup.invalid"
	}
	payload, err := json.Marshal(Archive{backupFormat, now.UTC(), &data})
	if err != nil {
		return nil, "backup.invalid"
	}
	blob, err := json.Marshal(envelope{payload, checksum(payload)})
	if err != nil {
		return nil, "backup.invalid"
	}
	if len(blob) > backupLimit {
		return nil, "backup.large"
	}
	return blob, ""
}

func Decode(blob []byte) (Archive, bool) {
	var doc envelope
	var a Archive
	if len(blob) > backupLimit || !utf8.Valid(blob) || json.Unmarshal(blob, &doc) != nil || doc.SHA256 != checksum(doc.Payload) {
		return Archive{}, false
	}
	d := json.NewDecoder(bytes.NewReader(doc.Payload))
	d.DisallowUnknownFields()
	if d.Decode(&a) != nil || a.Format != backupFormat || a.Created.IsZero() || a.Records == nil || !Valid(*a.Records) {
		return Archive{}, false
	}
	// Version 1 writes every field, including nil slices. Missing or duplicate
	// fields can otherwise decode as an empty workspace with a valid checksum.
	canonical, err := json.Marshal(a)
	if err != nil || !bytes.Equal(canonical, doc.Payload) {
		return Archive{}, false
	}
	return a, true
}

// The checksum detects damaged downloads, not trust. Check task, directory
// and dependency invariants independently before presenting the restore plan.
func Valid(r store.Records) bool {
	names := func(values []string) map[string]bool {
		set := make(map[string]bool, len(values))
		for _, v := range values {
			if strings.TrimSpace(v) == "" || strings.ContainsAny(v, "\x00\n\r") || set[v] {
				return nil
			}
			set[v] = true
		}
		return set
	}
	projects := names(r.Projects)
	if projects == nil || names(r.People) == nil {
		return false
	}
	for k, v := range r.Modules {
		if !projects[k] || names(v) == nil {
			return false
		}
	}
	byID := make(map[int]*planner.Task, len(r.Tasks))
	incoming := make(map[int]int)
	successors := make(map[int][]int)
	var ready []int
	for i := range r.Tasks {
		task := &r.Tasks[i]
		if task.ID <= 0 || task.ID > 2_000_000_000 || byID[task.ID] != nil || task.Container && (task.ParentID != 0 || !task.Done.IsZero()) {
			return false
		}
		if _, err := planner.SaveTask([]planner.Task{*task}, *task); err != nil {
			return false
		}
		byID[task.ID] = task
	}
	for _, task := range r.Tasks {
		if task.ParentID != 0 && (byID[task.ParentID] == nil || !byID[task.ParentID].Container) {
			return false
		}
		if task.Depends != "" {
			deps := planner.Prerequisites(task.Depends)
			if len(deps) > 40 || len(deps) != strings.Count(task.Depends, ",")+1 {
				return false
			}
			for _, id := range deps {
				dep := byID[id]
				if dep == nil || dep.Container || !task.Done.IsZero() && dep.Done.IsZero() {
					return false
				}
				incoming[task.ID]++
				successors[id] = append(successors[id], task.ID)
			}
		}
		if incoming[task.ID] == 0 {
			ready = append(ready, task.ID)
		}
	}
	for i := 0; i < len(ready); i++ {
		for _, id := range successors[ready[i]] {
			incoming[id]--
			if incoming[id] == 0 {
				ready = append(ready, id)
			}
		}
	}
	return len(ready) == len(r.Tasks)
}
