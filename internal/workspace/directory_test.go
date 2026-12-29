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
		if _, key := data.changeName(test.kind, "", test.old, "", true); key != "directory.inUse" {
			t.Fatal(key)
		}
		if _, key := data.changeName(test.kind, "", "", "  "+test.old+" ", false); key != "directory.duplicate" {
			t.Fatal(key)
		}
		if _, key := data.changeName(test.kind, "", "", " ", false); key != "directory.required" {
			t.Fatal(key)
		}
		next, key := data.changeName(test.kind, "", test.old, " "+test.name+" ", false)
		if key != "" || next.names(test.kind, "")[0] != test.name || data.names(test.kind, "")[0] != test.old {
			t.Fatal("rename changed previous snapshot or failed", key)
		}
		for i := range 2 {
			if linkedName(next.Tasks[i], test.kind, "") != test.name || linkedName(data.Tasks[i], test.kind, "") != test.old {
				t.Fatal("rename did not preserve task snapshot")
			}
		}
		if linkedName(next.Tasks[2], test.kind, "") != "" {
			t.Fatal("unrelated task changed")
		}
		data = next
	}
	if _, err = migrateTasks(1, []byte(`{"unexpected":true}`)); err == nil {
		t.Fatal("invalid task data accepted")
	}
}

func TestProjectModules(t *testing.T) {
	old := records{Projects: []string{"A", "B", "C"}, People: []string{"Lin"}, Tasks: []planner.Task{{ID: 1, Project: "A", Module: "Stock"}, {ID: 2, Project: "B", Module: "Stock"}, {ID: 3, Project: "A", Module: "Stock"}}}
	raw, err := json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	data, err := migrateTasks(2, raw)
	if err != nil {
		t.Fatal(err)
	}
	var r records
	if err = json.Unmarshal(data, &r); err != nil {
		t.Fatal(err)
	}
	if len(r.Modules["A"]) != 1 || len(r.Modules["B"]) != 1 || len(r.Projects) != 3 || len(r.People) != 1 {
		t.Fatalf("bad migration %+v", r)
	}
	if _, key := r.changeName("module", "D", "", "Z", false); key != "directory.missing" {
		t.Fatal(key)
	}
	if _, key := r.changeName("module", "A", "Stock", "", true); key != "directory.inUse" {
		t.Fatal(key)
	}
	if _, key := r.changeName("module", "A", "", " Stock ", false); key != "directory.duplicate" {
		t.Fatal(key)
	}
	renamed, key := r.changeName("module", "A", "Stock", "Parts", false)
	if key != "" || renamed.Tasks[0].Module != "Parts" || renamed.Tasks[2].Module != "Parts" || renamed.Tasks[1].Module != "Stock" || r.Tasks[0].Module != "Stock" || r.Modules["A"][0] != "Stock" {
		t.Fatalf("module rename: %s %+v", key, renamed)
	}
	next, key := renamed.changeName("project", "", "A", "Main", false)
	if key != "" || next.Modules["Main"][0] != "Parts" || len(next.Modules["A"]) != 0 || renamed.Modules["A"][0] != "Parts" {
		t.Fatal("module list did not follow project rename")
	}
	next, key = next.changeName("module", "C", "", " Stock ", false)
	if key != "" {
		t.Fatal(key)
	}
	if _, key = next.changeName("project", "", "C", "", true); key != "directory.hasModules" {
		t.Fatal(key)
	}
	next, key = next.changeName("module", "C", "Stock", "", true)
	if key != "" || len(next.Modules["C"]) != 0 {
		t.Fatal("unused module not removed")
	}
	if _, key = next.changeName("project", "", "C", "", true); key != "" {
		t.Fatal(key)
	}
}
