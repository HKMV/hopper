//go:build !js && !android && !ios

package workspace

import (
	"archive/zip"
	"encoding/xml"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
)

func TestReportExports(t *testing.T) {
	w := &Workspace{database: &database{data: records{Tasks: []planner.Task{
		{ID: 1, Owner: "A", Project: "P", Module: "Orders", Text: "=1+2", Done: parseDate("2026-11-01"), Days: 1.5},
		{ID: 2, Owner: "B", Project: "Q", Module: "Orders", Text: "B & <C>", Done: parseDate("2026-11-30"), Days: .5},
		{ID: 3, Owner: "B", Text: "ignore", Done: parseDate("2026-12-01")},
		{ID: 4, Owner: "C", Text: "ignore", Container: true, Done: parseDate("2026-11-15")},
	}}}}
	const start = "2026-11-01"
	owner := w.GroupReport(1, start, "owner", "Other")
	if owner.Text != w.View(3, 1, start).Report || strings.Contains(owner.Text, "ignore") {
		t.Fatal(owner)
	}
	modules := w.GroupReport(1, start, "module", "Other")
	if modules.Fingerprint != owner.Fingerprint || modules.Text != "P / Orders：\n\n1. =1+2/1.5\n\nQ / Orders：\n\n1. B & <C>/0.5\n\n" {
		t.Fatal(modules)
	}
	dir := t.TempDir()
	r := exportRequest{Span: 1, By: "project", Start: start, Snapshot: owner.Snapshot, Extension: "md", Path: filepath.Join(dir, "final.md"), Text: "报告\n\nFinal & <reviewed>", Summary: "Summary", Details: "Details", Overview: "Overview", Final: "Final", TaskList: "Tasks", Week: "Week {n}", SummaryLabels: []string{"Project", "Count", "Hours", "Days"}, DetailLabels: []string{"#", "Task", "Hours", "Days", "Week", "Planned", "Notes"}}
	if got := w.ExportReport(t.Context(), r); got.Error != "" {
		t.Fatal(got)
	}
	if b, err := os.ReadFile(r.Path); err != nil || string(b) != r.Text {
		t.Fatal(string(b), err)
	}
	r.Extension = "xlsx"
	if got := w.ExportReport(t.Context(), r); got.Error == "" {
		t.Fatal("overwrote a Markdown file with a workbook")
	}
	r.Path = filepath.Join(dir, "final.xlsx")
	// Task changes after approval (including re-opening an item) cannot change
	// the workbook source. In particular there is no live-data fallback.
	w.database.data.Tasks = nil
	snapshot := r.Snapshot
	for _, bad := range []string{"", "null", "{}", strings.Replace(snapshot, "2026-11-01", "2026-12-01", 1)} {
		r.Snapshot = bad
		if got := w.ExportReport(t.Context(), r); got.Error == "" {
			t.Fatal("accepted invalid snapshot", bad)
		}
		if _, err := os.Stat(r.Path); !os.IsNotExist(err) {
			t.Fatal("invalid snapshot wrote file", err)
		}
	}
	r.Snapshot = snapshot
	if got := w.ExportReport(t.Context(), r); got.Error != "" {
		t.Fatal(got)
	}
	z, err := zip.OpenReader(r.Path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	sheets := map[string]string{}
	for _, f := range z.File {
		file, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		var raw struct{}
		if err := xml.Unmarshal(b, &raw); err != nil {
			t.Fatal(f.Name, err)
		}
		if strings.Contains(string(b), "<f>") || strings.Contains(string(b), "ignore") {
			t.Fatal("formula or non-report item", f.Name)
		}
		sheets[f.Name] = string(b)
	}
	for i, match := range []string{"Week 6 (11/30–11/30)", "=1+2", "B &amp; &lt;C&gt;", "Final &amp; &lt;reviewed&gt;"} {
		if !strings.Contains(sheets["xl/worksheets/sheet"+strconv.Itoa(i+1)+".xml"], match) {
			t.Fatalf("sheet %d missing %s", i+1, match)
		}
	}
}

func TestReportMobileDelivery(t *testing.T) {
	link, err := reportDownload("example.md", "text/markdown", []byte("final"))
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	for _, url := range []string{link + "x", link} {
		res, err := client.Get(url)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if url != link {
			if res.StatusCode != 404 {
				t.Fatal(res.Status)
			}
			continue
		}
		if string(body) != "final" || !strings.Contains(res.Header.Get("Content-Disposition"), "example.md") {
			t.Fatal(res.Status, string(body))
		}
		if again, err := client.Get(link); err == nil {
			again.Body.Close()
			if again.StatusCode == 200 {
				t.Fatal("download replay")
			}
		}
		return
	}
}
