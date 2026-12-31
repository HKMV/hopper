//go:build !js

package backup

import (
	"bytes"
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
)

// Archives written before the source person existed have no such field. They
// must still pass the canonical check and restore with an empty value.
func TestBackupWithoutSourcePerson(t *testing.T) {
	payload := `{"Format":"hopper/1","Created":"2026-08-04T01:02:03Z","Records":{"Tasks":[{"Container":false,"ParentID":0,"Origin":"","Depends":"","Acceptance":"","Reference":"","Headline":"","Design":"","ID":1,"Text":"旧需求","Project":"P","Module":"M","Owner":"","Source":"记事本","Days":1,"Created":"2026-08-04T00:00:00Z","Plan":"2026-08-04T00:00:00Z","Done":"0001-01-01T00:00:00Z"}],"Projects":["P"],"People":null,"Modules":null}}`
	blob := fmt.Sprintf(`{"Payload":%s,"SHA256":"%s"}`, payload, checksum([]byte(payload)))
	archive, ok := Decode([]byte(blob))
	if !ok || len(archive.Records.Tasks) != 1 || archive.Records.Tasks[0].SourcePerson != "" || archive.Records.Tasks[0].Source != "记事本" {
		t.Fatalf("legacy archive rejected: %+v", archive)
	}
}

func TestBackupKeepsSourcePerson(t *testing.T) {
	data := store.Records{Tasks: []planner.Task{{ID: 1, Text: "订单", Source: "记事本", SourcePerson: "苏晓", Created: time.Date(2026, 8, 4, 0, 0, 0, 0, time.UTC)}}}
	blob, key := encodeBackup(data, time.Date(2026, 8, 4, 1, 2, 3, 0, time.UTC))
	if key != "" {
		t.Fatal(key)
	}
	archive, ok := Decode(blob)
	if !ok || archive.Records.Tasks[0].SourcePerson != "苏晓" || archive.Records.Tasks[0].Source != "记事本" {
		t.Fatalf("source person lost: %+v", archive)
	}
	// A task without the optional name stays out of the JSON, so archives from
	// this version remain canonical for both shapes.
	if !bytes.Contains(blob, []byte(`"SourcePerson"`)) {
		t.Fatal("source person missing from the payload")
	}
	empty, key := encodeBackup(store.Records{Tasks: []planner.Task{{ID: 1, Text: "订单", Created: time.Date(2026, 8, 4, 0, 0, 0, 0, time.UTC)}}}, time.Date(2026, 8, 4, 1, 2, 3, 0, time.UTC))
	if key != "" || bytes.Contains(empty, []byte(`"SourcePerson"`)) {
		t.Fatalf("empty source person written: %s", empty)
	}
	if _, ok := Decode(empty); !ok {
		t.Fatal("archive without the optional field rejected")
	}
}

func TestBackupIncompleteRecords(t *testing.T) {
	for _, fields := range []string{`{}`, `{"Tasks":null,"Projects":null,"People":null}`, `{"Tasks":null,"Tasks":null,"Projects":null,"People":null,"Modules":null}`} {
		payload := fmt.Sprintf(`{"Format":"hopper/1","Created":"2026-08-04T01:02:03Z","Records":%s}`, fields)
		blob := fmt.Sprintf(`{"Payload":%s,"SHA256":"%s"}`, payload, checksum([]byte(payload)))
		if _, ok := Decode([]byte(blob)); ok {
			t.Errorf("accepted incomplete or ambiguous records %s", fields)
		}
	}
}
