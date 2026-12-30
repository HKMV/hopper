// Package backup stores and validates business snapshots locally and on WebDAV.
package backup

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/HKMV/hopper/internal/workspace/store"
)

type Result struct {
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

func failBackup(key string) Result { return Result{Error: key} }

func (l Local) List(ctx context.Context, target Target) Result {
	var names []string
	var key string
	res := Result{}
	if target.Remote {
		names, key = target.list(ctx)
	} else {
		names, key = l.list()
		res.Location = l.Location()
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
	if metadata := l.metadata(); metadata != nil {
		res.Last, _ = metadata.GetItem(target.lastKey())
		if !target.Remote {
			schedule, key := readSchedule(metadata)
			res.Hours, res.Keep, res.PolicyError = schedule.Hours, schedule.Keep, key
		}
	}
	return res
}

func (l Local) Create(ctx context.Context, target Target, data store.Records) Result {
	now := time.Now()
	blob, key := encodeBackup(data, now)
	if key != "" {
		return failBackup(key)
	}
	name := ArchiveName(now)
	if target.Remote {
		_, key = target.request(ctx, "PUT", name, blob)
	} else {
		key = l.write(name, blob)
	}
	if key != "" {
		return failBackup(key)
	}
	return l.recordBackup(target, name, now)
}

func (l Local) Remove(name string) string {
	if !backupFile.MatchString(name) {
		return "backup.invalid"
	}
	return l.remove(name)
}

func (l Local) Read(ctx context.Context, target Target, name string) (Archive, string) {
	if !backupFile.MatchString(name) {
		return Archive{}, "backup.invalid"
	}
	var blob []byte
	var key string
	if target.Remote {
		blob, key = target.request(ctx, "GET", name, nil)
	} else {
		blob, key = l.read(name)
	}
	if key != "" {
		return Archive{}, key
	}
	doc, ok := Decode(blob)
	if !ok {
		return Archive{}, "backup.invalid"
	}
	return doc, ""
}

// SafetyCopy must succeed before the workspace replaces its records.
func (l Local) SafetyCopy(data store.Records) (string, string) {
	now := time.Now()
	before, key := encodeBackup(data, now)
	if key != "" {
		return "", key
	}
	safety := strings.TrimSuffix(ArchiveName(now), ".json") + "-safety.json"
	if l.write(safety, before) != "" {
		return "", "backup.safetyFailed"
	}
	return safety, ""
}
