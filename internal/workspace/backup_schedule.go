package workspace

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"
)

// Schedule and receipts belong to this device, never to the business snapshot.
type backupMetadata interface {
	GetItem(string) (string, bool)
	SetItem(string, string) error
}

const scheduleKey = "hopper.localBackup.v1"

type backupReceipt struct{ Name, Hash string }
type localSchedule struct {
	Hours, Keep int
	Owned       []backupReceipt // newest first, including only backups this installation created
}

func (p localSchedule) valid() bool {
	return slices.Contains([]int{0, 6, 24, 168}, p.Hours) && slices.Contains([]int{0, 3, 7, 30}, p.Keep)
}
func readSchedule(store backupMetadata) (localSchedule, string) {
	var p localSchedule
	raw, ok := store.GetItem(scheduleKey)
	if ok && (json.Unmarshal([]byte(raw), &p) != nil || !p.valid()) {
		return localSchedule{}, "settings.error"
	}
	return p, ""
}
func (p localSchedule) save(store backupMetadata) string {
	data, err := json.Marshal(p)
	if err != nil || store.SetItem(scheduleKey, string(data)) != nil {
		return "settings.error"
	}
	return ""
}
func (t backupTarget) lastKey() string {
	const prefix = "hopper.lastBackup.v1."
	if !t.Remote {
		return prefix + "local"
	}
	return prefix + checksum([]byte(strings.TrimRight(t.Endpoint, "/")+"\n"+t.Username))
}
func (w *Workspace) recordBackup(target backupTarget, name string, now time.Time) backupResult {
	result := backupResult{Name: name, Last: now.Local().Format(time.DateTime)}
	if store := w.backups.metadata(); store != nil && store.SetItem(target.lastKey(), result.Last) != nil {
		result.PolicyError = "backupNext.historyError"
	}
	return result
}

// SetBackupSchedule never prunes when enabling or reducing retention. Only a
// successful new automatic write can retire older copies, and never WebDAV.
func (w *Workspace) SetBackupSchedule(_ context.Context, hours, keep int) backupResult {
	w.writer.Lock()
	defer w.writer.Unlock()
	store := w.backups.metadata()
	if store == nil {
		return failBackup("settings.error")
	}
	p, key := readSchedule(store)
	if key != "" {
		return failBackup(key)
	}
	p.Hours, p.Keep = hours, keep
	if !p.valid() {
		return failBackup("settings.error")
	}
	if key = p.save(store); key != "" {
		return failBackup(key)
	}
	return backupResult{Hours: p.Hours, Keep: p.Keep}
}

func (w *Workspace) RunBackupSchedule(_ context.Context) backupResult {
	return w.runBackupSchedule(time.Now())
}
func (w *Workspace) runBackupSchedule(now time.Time) backupResult {
	w.writer.Lock()
	defer w.writer.Unlock()
	store := w.backups.metadata()
	if store == nil || w.failed() {
		return failBackup("storage.error")
	}
	schedule, key := readSchedule(store)
	if key != "" {
		return failBackup(key)
	}
	if schedule.Hours == 0 {
		return backupResult{}
	}
	names, key := w.backups.list()
	if key != "" {
		return failBackup(key)
	}
	files := make(map[string]bool, len(names))
	for _, name := range names {
		if backupFile.MatchString(name) && strings.HasSuffix(name, "-auto.json") {
			files[name] = true
		}
	}
	owned := slices.DeleteFunc(schedule.Owned, func(r backupReceipt) bool { return !files[r.Name] })
	if len(owned) > 0 {
		last, _ := time.Parse(backupStamp, backupFile.FindStringSubmatch(owned[0].Name)[1])
		if now.Before(last.Add(time.Duration(schedule.Hours) * time.Hour)) {
			return backupResult{}
		}
	}
	blob, key := encodeBackup(w.current(), now)
	if key != "" {
		return failBackup(key)
	}
	name := strings.TrimSuffix(archiveName(now), ".json") + "-auto.json"
	if key = w.backups.write(name, blob); key != "" {
		return failBackup(key)
	}
	result := w.recordBackup(backupTarget{}, name, now)
	schedule.Owned = append([]backupReceipt{{name, checksum(blob)}}, owned...)
	if key = schedule.save(store); key != "" {
		result.PolicyError = key
		return result
	}
	if schedule.Keep > 0 && len(schedule.Owned) > schedule.Keep {
		kept := slices.Clone(schedule.Owned[:schedule.Keep])
		for _, receipt := range schedule.Owned[schedule.Keep:] {
			// A file copied in by hand or replaced under an old name belongs to
			// the user. A matching filename alone must never permit deletion.
			raw, problem := w.backups.read(receipt.Name)
			if problem != "" {
				kept = append(kept, receipt)
				result.PolicyError = "backupNext.retentionError"
				continue
			}
			if checksum(raw) != receipt.Hash {
				continue
			}
			if w.backups.remove(receipt.Name) != "" {
				kept = append(kept, receipt)
				result.PolicyError = "backupNext.retentionError"
			}
		}
		schedule.Owned = kept
		if key = schedule.save(store); key != "" {
			result.PolicyError = key
		}
	}
	return result
}
