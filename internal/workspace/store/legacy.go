package store

import (
	"encoding/json"
	"fmt"
)

type LegacyReader func(key string) (string, bool, error)

func importValue(get LegacyReader, key string, version int, dest any) error {
	raw, found, err := get(key)
	if err != nil || !found {
		return err
	}
	var entry struct {
		Version int
		Value   json.RawMessage
	}
	if err = json.Unmarshal([]byte(raw), &entry); err != nil {
		return err
	}
	if key == "hopper.tasks" && entry.Version < version {
		entry.Value, err = migrateTasks(entry.Version, entry.Value)
		if err != nil {
			return err
		}
	} else if entry.Version != version {
		return fmt.Errorf("unsupported %s version %d", key, entry.Version)
	}
	if string(entry.Value) == "null" {
		return fmt.Errorf("missing %s value", key)
	}
	return json.Unmarshal(entry.Value, dest)
}

// Version 1 stored a task array. Version 2 added independent projects and people.
// Import existing module names without losing entries that have no tasks yet.
func migrateTasks(version int, data json.RawMessage) (json.RawMessage, error) {
	var r Records
	var target any
	switch version {
	case 1:
		target = &r.Tasks
	case 2:
		target = &r
	default:
		return nil, fmt.Errorf("unsupported task version %d", version)
	}
	if err := json.Unmarshal(data, target); err != nil {
		return nil, err
	}
	for _, task := range r.Tasks {
		r.Remember(task)
	}
	return json.Marshal(r)
}
