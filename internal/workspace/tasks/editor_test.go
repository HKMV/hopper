package tasks

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/HKMV/hopper/internal/workspace/testdb"
)

func TestSourcePersonEditAndRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "editor.db")
	db := testdb.Open(t, path, testdb.Empty)
	w := New(db, nil)
	ctx := context.Background()
	if r := w.Save(ctx, draft{Text: "订单导出", Owner: "林川", Source: "记事本"}, 0); r.Error != "" || w.Edit(r.ID).SourcePerson != "" {
		t.Fatalf("initial save: %+v", r)
	}
	// The name is free text, independent of the captured app and the assignee.
	edited := w.Edit(1)
	edited.SourcePerson = "  苏晓  "
	if r := w.Save(ctx, edited, 0); r.Error != "" {
		t.Fatal(r.Error)
	}
	if got := w.Edit(1); got.SourcePerson != "苏晓" || got.Source != "记事本" || got.Owner != "林川" {
		t.Fatalf("edit lost: %+v", got)
	}
	// A source person is not an assignable directory entry.
	if people := db.Current().People; len(people) != 1 || people[0] != "林川" {
		t.Fatalf("directory polluted: %v", people)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	restored := testdb.Open(t, path, nil)
	w = New(restored, nil)
	if got := w.Edit(1); got.SourcePerson != "苏晓" || got.Source != "记事本" {
		t.Fatalf("restart lost source person: %+v", got)
	}
	// A draft from an older client has no sourcePerson and clears the field.
	legacy := w.Edit(1)
	legacy.SourcePerson = ""
	if r := w.Save(ctx, legacy, 0); r.Error != "" || w.Edit(1).SourcePerson != "" {
		t.Fatalf("clear: %+v", r)
	}
}
