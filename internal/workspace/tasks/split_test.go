package tasks

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/testdb"
)

func TestSplitCommitAndRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "split.db")
	db := testdb.Open(t, path, testdb.Empty)
	w := New(db, nil)
	ctx := context.Background()
	rows := []splitRow{
		{Code: "T1", Title: "筛选批次", Days: "0.5", Owner: "A", Plan: "2027-02-01", Selected: true, Reference: "R1", Acceptance: "仅返回 B01"},
		{Code: "T2", Title: "导出单据", Days: "1.25", Owner: "A", Plan: "2027-02-01", Selected: true, Needs: []string{"T1"}},
		{Code: "T3", Title: "later"},
	}
	d := draft{Text: "筛选批次；导出单据", Owner: "A", Days: "6", Plan: "2027-02-01", Project: "WMS", Module: "出库", Source: "Orders", SourcePerson: "苏晓", Children: rows}
	save := func(d draft, want string) {
		t.Helper()
		if got := w.Save(ctx, d, 0).Error; got != want {
			t.Fatalf("save %d: got %q want %q", d.ID, got, want)
		}
	}
	rows[0].Needs = []string{"T2"}
	save(d, "split.cycle")
	if len(w.db.Current().Tasks) != 0 {
		t.Fatal("partial commit on dependency cycle")
	}
	rows[0].Needs = nil
	rows[0].Selected = false
	save(d, "split.missing")
	rows[0].Selected = true
	if _, err := db.Exec(`CREATE TRIGGER fail_one BEFORE INSERT ON tasks WHEN NEW.id=3 BEGIN SELECT RAISE(ABORT,'test rollback'); END;`); err != nil {
		t.Fatal(err)
	}
	save(d, "storage.writeError")
	var count int
	if err := db.QueryRow("SELECT count(*) FROM tasks").Scan(&count); err != nil || count != 0 || len(w.db.Current().Tasks) != 0 {
		t.Fatalf("partial transaction: %d %v", count, err)
	}
	if _, err := db.Exec("DROP TRIGGER fail_one"); err != nil {
		t.Fatal(err)
	}
	save(d, "")
	all := w.db.Current().Tasks
	if len(all) != 3 || !w.Edit(1).Container || all[0].ParentID != 1 || all[1].Depends != "2" || all[1].Project != "WMS" || !all[0].Done.IsZero() {
		t.Fatal("unexpected persisted graph")
	}
	if all[0].SourcePerson != "苏晓" || all[1].SourcePerson != "苏晓" || all[2].SourcePerson != "苏晓" || all[0].Source != "Orders" {
		t.Fatalf("children lost the source: %+v", all)
	}
	if got := planner.WeeklyLoad(all, "A", planner.ParseDate(d.Plan), 0); got != 1.75 || len(planner.BoardTasks(all, planner.Period{Anchor: planner.ParseDate(d.Plan)})) != 2 {
		t.Fatal("parent counted", got)
	}
	child := w.Edit(3)
	child.Finished = true
	save(child, "split.blocked")
	first := w.Edit(2)
	first.Finished = true
	first.Headline = "批次条件"
	save(first, "")
	save(child, "")
	first.Finished = false
	save(first, "split.reopen")
	parent := w.Edit(1)
	parent.Children = rows
	save(parent, "split.nothing")
	rows[1].Title = "验收导出结果"
	rows[1].Owner = ""
	rows[1].Plan = ""
	save(parent, "")
	if len(w.db.Current().Tasks) != 4 || w.Edit(4).Depends != "2" || w.Edit(4).Finished || w.Edit(4).Owner != "" {
		t.Fatal("partial reimport lost existing prerequisite")
	}
	db.Close()
	restored := testdb.Open(t, path, nil)
	w = New(restored, nil)
	if len(w.db.Current().Tasks) != 4 || w.Edit(2).Acceptance != "仅返回 B01" || w.Edit(3).Depends != "2" || !w.Edit(1).Container || w.Edit(2).SourcePerson != "苏晓" {
		t.Fatal("restart lost graph")
	}
	if len(w.SimilarRequests(draft{Text: "筛选批次, 导出单据！"})) == 0 || len(w.SimilarRequests(w.Edit(1))) != 0 {
		t.Fatal("local similarity should ignore self and child tasks")
	}
}

func TestSplitValidation(t *testing.T) {
	w := New(new(store.Session), nil)
	rows := w.SplitLines(splitSource{Requirements: "1. 添加批次；2. 导出订单"}).Rows
	if len(rows) != 2 || rows[0].Title != "添加批次" {
		t.Fatal(rows)
	}
	rows[1].Title = "添加 批次!"
	if w.ReviewSplit(draft{}, rows).Error != "split.duplicate" {
		t.Fatal("normalized duplicates accepted")
	}
	rows[1].Title = "验收"
	rows[0].Days = "NaN"
	if w.ReviewSplit(draft{}, rows).Error != "split.daysError" {
		t.Fatal("bad effort")
	}
	rows[0].Days = ""
	rows[0].Needs = []string{"T1"}
	if w.ReviewSplit(draft{}, rows).Error != "split.cycle" {
		t.Fatal("self link")
	}
	source := splitSource{Kind: "technical", Version: 3, Requirements: "R1 批次", Design: "R1 库存索引"}
	plan := decodeSplit(source, `{"rows":[{"code":"T1","title":"添加索引","acceptance":"已验证","reference":"R1","owner":"invented","plan":"2028-03-05"}]}`)
	if len(plan.Rows) != 1 || plan.Rows[0].Owner != "" || plan.Rows[0].Plan != "" || !strings.Contains(plan.Rows[0].Reference, "v3 R1") {
		t.Fatal(plan)
	}
	if decodeSplit(source, `{"rows":[{"code":"T1","reference":"R8","acceptance":"ok"}]}`).Error == "" {
		t.Fatal("accepted unknown R8")
	}
}

func TestSplitUpgradeFromDesignSchema(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v3.db")
	schema, err := os.ReadFile("testdata/v3.sql")
	if err != nil {
		t.Fatal(err)
	}
	db, err := store.Connect(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err = db.Exec(string(schema) + `INSERT INTO settings(id,revision,theme,language,mode,no_shortcut) VALUES(1,3,'indigo','en','dark',1);
INSERT INTO tasks(id,position,project,module,owner,source,created,plan,done,body,headline,design,days) VALUES(12,0,'P','M','','','2026-12-10T00:00:00Z','0001-01-01T00:00:00Z','0001-01-01T00:00:00Z', '原始文字','库存','{"revision":2}',4);`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	upgraded := testdb.Open(t, path, nil)
	w := New(upgraded, nil)
	d := w.Edit(12)
	if d.Text != "原始文字" || d.Design != `{"revision":2}` || d.Container || d.ParentID != 0 || d.Headline != "库存" || d.Days != "4" {
		t.Fatalf("v3 content lost: %+v", d)
	}
	d.Children = []splitRow{{Code: "T1", Title: "校验结余", Selected: true}}
	if result := w.Save(context.Background(), d, 0); result.Error != "" || !w.Edit(12).Container || w.Edit(13).ParentID != 12 || w.Edit(12).Design != d.Design {
		t.Fatal(result.Error)
	}
}
