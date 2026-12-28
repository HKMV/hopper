package workspace

import (
	"encoding/json"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
)

func TestDirectoryMigrationAndReferences(t *testing.T) {
	tasks := []planner.Task{{ID: 1, Project: "制造", Owner: "陈", Text: "A"}, {ID: 2, Project: "制造", Owner: "陈", Text: "B"}, {ID: 3, Text: "C"}}
	raw, err := json.Marshal(tasks)
	if err != nil {
		t.Fatal(err)
	}
	migrated, err := migrateTasks(1, raw)
	if err != nil {
		t.Fatal(err)
	}
	var data records
	if err = json.Unmarshal(migrated, &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Projects) != 1 || len(data.People) != 1 || len(data.Tasks) != 3 {
		t.Fatalf("migration: %+v", data)
	}
	for _, test := range []struct{ kind, old, name string }{{"project", "制造", "生产"}, {"person", "陈", "林"}} {
		if _, key := data.changeName(test.kind, test.old, "", true); key != "directory.inUse" {
			t.Fatal(key)
		}
		if _, key := data.changeName(test.kind, "", "  "+test.old+" ", false); key != "directory.duplicate" {
			t.Fatal(key)
		}
		if _, key := data.changeName(test.kind, "", " ", false); key != "directory.required" {
			t.Fatal(key)
		}
		next, key := data.changeName(test.kind, test.old, " "+test.name+" ", false)
		if key != "" || next.names(test.kind)[0] != test.name || data.names(test.kind)[0] != test.old {
			t.Fatal("rename changed previous snapshot or failed", key)
		}
		for i := range 2 {
			if linkedName(next.Tasks[i], test.kind) != test.name || linkedName(data.Tasks[i], test.kind) != test.old {
				t.Fatal("rename did not preserve task snapshot")
			}
		}
		if linkedName(next.Tasks[2], test.kind) != "" {
			t.Fatal("unrelated task changed")
		}
		data = next
	}
	if _, err = migrateTasks(1, []byte(`{"unexpected":true}`)); err == nil {
		t.Fatal("invalid task data accepted")
	}
}
