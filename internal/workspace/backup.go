package workspace

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/HKMV/hopper/internal/planner"
)

const backupLimit = 32 << 20
const backupFormat = "hopper/1"
const backupStamp = "20060102T150405.000Z"

var backupFile = regexp.MustCompile(`^hopper-([0-9]{8}T[0-9]{6}\.[0-9]{3}Z)-[0-9a-f]{16}(-auto|-safety)?\.json$`)

// Share only business records. Never serialize the SQLite image, endpoint,
// credentials, device preferences or editor/report drafts into a backup.
type archive struct {
	Format  string
	Created time.Time
	Records *records
}
type envelope struct {
	Payload json.RawMessage
	SHA256  string
}

type backupResult struct {
	Error, Name, Created, Token, Location     string
	Tasks, Projects, People                   int
	Names                                     []string
	BeforeTasks, BeforeProjects, BeforePeople int
	Added, Changed, Removed                   int
	Changes                                   []backupChange
	Last, Safety                              string
	Hours, Keep                               int
	PolicyError                               string
}
type restorePlan struct {
	token    string
	revision int64
	data     records
}

func archiveName(now time.Time) string {
	var id [8]byte
	rand.Read(id[:])
	return fmt.Sprintf("hopper-%s-%x.json", now.UTC().Format(backupStamp), id)
}
func checksum(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
func encodeBackup(data records, now time.Time) ([]byte, string) {
	if !validRecords(data) {
		return nil, "backup.invalid"
	}
	payload, err := json.Marshal(archive{backupFormat, now.UTC(), &data})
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
func decodeBackup(blob []byte) (archive, bool) {
	var doc envelope
	var a archive
	if len(blob) > backupLimit || !utf8.Valid(blob) || json.Unmarshal(blob, &doc) != nil || doc.SHA256 != checksum(doc.Payload) {
		return archive{}, false
	}
	d := json.NewDecoder(bytes.NewReader(doc.Payload))
	d.DisallowUnknownFields()
	if d.Decode(&a) != nil || a.Format != backupFormat || a.Created.IsZero() || a.Records == nil || !validRecords(*a.Records) {
		return archive{}, false
	}
	// Version 1 writes every field, including nil slices. Missing or duplicate
	// fields can otherwise decode as an empty workspace with a valid checksum.
	canonical, err := json.Marshal(a)
	if err != nil || !bytes.Equal(canonical, doc.Payload) {
		return archive{}, false
	}
	return a, true
}

// The checksum detects damaged downloads, not trust. Check task, directory
// and dependency invariants independently before presenting the restore plan.
func validRecords(r records) bool {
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
			deps := prerequisites(task.Depends)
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

func failBackup(key string) backupResult { return backupResult{Error: key} }
func (w *Workspace) BackupList(ctx context.Context, target backupTarget) backupResult {
	var names []string
	var key string
	res := backupResult{}
	if target.Remote {
		names, key = target.list(ctx)
	} else {
		names, key = w.backups.list()
		res.Location = w.backups.location()
	}
	if key != "" {
		return failBackup(key)
	}
	slices.Sort(names)
	slices.Reverse(names)
	for _, name := range slices.Compact(names) {
		m := backupFile.FindStringSubmatch(name)
		if m == nil {
			continue
		}
		_, err := time.Parse(backupStamp, m[1])
		if err != nil {
			continue
		}
		res.Names = append(res.Names, name)
		if !target.Remote && res.Safety == "" && strings.HasSuffix(name, "-safety.json") {
			res.Safety = name
		}
	}
	if store := w.backups.metadata(); store != nil {
		res.Last, _ = store.GetItem(target.lastKey())
		if !target.Remote {
			schedule, key := readSchedule(store)
			res.Hours, res.Keep, res.PolicyError = schedule.Hours, schedule.Keep, key
		}
	}
	return res
}
func (w *Workspace) BackupCreate(ctx context.Context, target backupTarget) backupResult {
	if w.failed() {
		return failBackup("storage.error")
	}
	now := time.Now()
	blob, key := encodeBackup(w.current(), now)
	if key != "" {
		return failBackup(key)
	}
	name := archiveName(now)
	if target.Remote {
		_, key = target.request(ctx, "PUT", name, blob)
	} else {
		key = w.backups.write(name, blob)
	}
	if key != "" {
		return failBackup(key)
	}
	return w.recordBackup(target, name, now)
}
func (w *Workspace) BackupRemove(_ context.Context, name string) string {
	if !backupFile.MatchString(name) {
		return "backup.invalid"
	}
	return w.backups.remove(name)
}

// Freeze the exact validated bytes during review. The confirmation never
// downloads a mutable remote file a second time or overwrites intervening edits.
func (w *Workspace) BackupPreview(ctx context.Context, target backupTarget, name string) backupResult {
	if !backupFile.MatchString(name) {
		return failBackup("backup.invalid")
	}
	var blob []byte
	var key string
	if target.Remote {
		blob, key = target.request(ctx, "GET", name, nil)
	} else {
		blob, key = w.backups.read(name)
	}
	if key != "" {
		return failBackup(key)
	}
	doc, ok := decodeBackup(blob)
	if !ok {
		return failBackup("backup.invalid")
	}
	w.writer.Lock()
	defer w.writer.Unlock()
	if w.failed() {
		return failBackup("storage.error")
	}
	data := *doc.Records
	token := rand.Text()
	w.restore = &restorePlan{token, w.revision, data}
	result := compareBackup(w.current(), data)
	result.Name, result.Token, result.Created = name, token, doc.Created.Local().Format(time.DateTime)
	return result
}
func (w *Workspace) CancelRestore(_ context.Context, token string) {
	w.writer.Lock()
	defer w.writer.Unlock()
	if w.restore != nil && w.restore.token == token {
		w.restore = nil
	}
}
func (w *Workspace) BackupRestore(_ context.Context, token string) backupResult {
	w.writer.Lock()
	defer w.writer.Unlock()
	plan := w.restore
	if plan == nil || token != plan.token {
		return failBackup("backup.changed")
	}
	w.restore = nil
	if w.failed() || plan.revision != w.revision {
		return failBackup("backup.changed")
	}
	now := time.Now()
	before, key := encodeBackup(w.current(), now)
	if key != "" {
		return failBackup(key)
	}
	safety := strings.TrimSuffix(archiveName(now), ".json") + "-safety.json"
	if w.backups.write(safety, before) != "" {
		return failBackup("backup.safetyFailed")
	}
	if w.commitRecords(plan.data, w.prefs, w.ai, true) != nil {
		return failBackup("storage.writeError")
	}
	return backupResult{Name: safety}
}
