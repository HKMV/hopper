package backup

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/workspace/store"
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

func readSchedule(metadata backupMetadata) (localSchedule, string) {
	var p localSchedule
	raw, ok := metadata.GetItem(scheduleKey)
	if ok && (json.Unmarshal([]byte(raw), &p) != nil || !p.valid()) {
		return localSchedule{}, "settings.error"
	}
	return p, ""
}

func (p localSchedule) save(metadata backupMetadata) string {
	data, err := json.Marshal(p)
	if err != nil || metadata.SetItem(scheduleKey, string(data)) != nil {
		return "settings.error"
	}
	return ""
}

func (t Target) lastKey() string {
	const prefix = "hopper.lastBackup.v1."
	if !t.Remote {
		return prefix + "local"
	}
	return prefix + checksum([]byte(strings.TrimRight(t.Endpoint, "/")+"\n"+t.Username))
}

func (l Local) recordBackup(target Target, name string, now time.Time) Result {
	result := Result{Name: name, Last: now.Local().Format(time.DateTime)}
	if metadata := l.metadata(); metadata != nil && metadata.SetItem(target.lastKey(), result.Last) != nil {
		result.PolicyError = "backupNext.historyError"
	}
	return result
}

// SetSchedule never prunes when enabling or reducing retention. Only a
// successful new automatic write can retire older copies, and never WebDAV.
func (l Local) SetSchedule(hours, keep int) Result {
	metadata := l.metadata()
	if metadata == nil {
		return failBackup("settings.error")
	}
	p, key := readSchedule(metadata)
	if key != "" {
		return failBackup(key)
	}
	p.Hours, p.Keep = hours, keep
	if !p.valid() {
		return failBackup("settings.error")
	}
	if key = p.save(metadata); key != "" {
		return failBackup(key)
	}
	return Result{Hours: p.Hours, Keep: p.Keep}
}

func (l Local) RunSchedule(now time.Time, data store.Records) Result {
	metadata := l.metadata()
	if metadata == nil {
		return failBackup("storage.error")
	}
	schedule, key := readSchedule(metadata)
	if key != "" {
		return failBackup(key)
	}
	if schedule.Hours == 0 {
		return Result{}
	}
	names, key := l.list()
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
			return Result{}
		}
	}
	blob, key := encodeBackup(data, now)
	if key != "" {
		return failBackup(key)
	}
	name := strings.TrimSuffix(ArchiveName(now), ".json") + "-auto.json"
	if key = l.write(name, blob); key != "" {
		return failBackup(key)
	}
	result := l.recordBackup(Target{}, name, now)
	schedule.Owned = append([]backupReceipt{{name, checksum(blob)}}, owned...)
	if key = schedule.save(metadata); key != "" {
		result.PolicyError = key
		return result
	}
	if schedule.Keep > 0 && len(schedule.Owned) > schedule.Keep {
		kept := slices.Clone(schedule.Owned[:schedule.Keep])
		for _, receipt := range schedule.Owned[schedule.Keep:] {
			// A file copied in by hand or replaced under an old name belongs to
			// the user. A matching filename alone must never permit deletion.
			raw, problem := l.read(receipt.Name)
			if problem != "" {
				kept = append(kept, receipt)
				result.PolicyError = "backupNext.retentionError"
				continue
			}
			if checksum(raw) != receipt.Hash {
				continue
			}
			if l.remove(receipt.Name) != "" {
				kept = append(kept, receipt)
				result.PolicyError = "backupNext.retentionError"
			}
		}
		schedule.Owned = kept
		if key = schedule.save(metadata); key != "" {
			result.PolicyError = key
		}
	}
	return result
}
