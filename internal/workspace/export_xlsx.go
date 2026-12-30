package workspace

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"math"
	"strings"

	"github.com/HKMV/hopper/internal/planner"
)

// Small OOXML writer. Use inline strings even when user input starts with =, +,
// - or @. Excel must never interpret a pasted task or an AI draft as a formula.
const spreadsheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships"

type reportSheet struct {
	name   string
	widths []int
	rows   [][]any
}

func escapedCell(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}
func columnLabel(i int) string {
	if i > 26 {
		return columnLabel((i-1)/26) + string(rune('A'+(i-1)%26))
	}
	return string(rune('A' + i - 1))
}
func (s reportSheet) content() (string, error) {
	var b strings.Builder
	fmt.Fprintf(&b, `<worksheet xmlns="%s"><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>`, spreadsheetNS)
	for i, w := range s.widths {
		fmt.Fprintf(&b, `<col min="%d" max="%d" width="%d" customWidth="1"/>`, i+1, i+1, w)
	}
	b.WriteString(`</cols><sheetData>`)
	for i, row := range s.rows {
		style := 0
		if i < 2 || len(row) == 1 && len(s.widths) > 1 {
			style = 1
		}
		fmt.Fprintf(&b, `<row r="%d">`, i+1)
		for j, v := range row {
			fmt.Fprintf(&b, `<c r="%s%d" s="%d"`, columnLabel(j+1), i+1, style)
			if text, ok := v.(string); ok {
				if len([]rune(text)) > 32767 {
					return "", fmt.Errorf("cell too long: %d", i)
				}
				fmt.Fprintf(&b, ` t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>`, escapedCell(text))
			} else {
				fmt.Fprintf(&b, `><v>%v</v></c>`, v)
			}
		}
		b.WriteString(`</row>`)
	}
	b.WriteString(`</sheetData>`)
	if len(s.widths) > 1 {
		fmt.Fprintf(&b, `<mergeCells count="1"><mergeCell ref="A1:%s1"/></mergeCells>`, columnLabel(len(s.widths)))
	}
	b.WriteString(`</worksheet>`)
	return b.String(), nil
}

func reportWorkbook(r exportRequest, tasks []planner.Task) ([]byte, error) {
	p := planner.Period{Anchor: parseDate(r.Start), Unit: planner.Span(r.Span)}
	groups := reportBuckets(tasks, r.By, r.Missing)
	summary := reportSheet{name: r.Summary, widths: []int{32, 16, 23, 23}}
	detail := reportSheet{name: r.Details, widths: []int{10, 58, 18, 18, 15, 20, 36}}
	overview := reportSheet{name: r.Overview, widths: []int{10, 32, 84}}
	final := reportSheet{name: r.Final, widths: []int{106}}
	labels := func(a []string) []any {
		out := make([]any, len(a))
		for i, s := range a {
			out[i] = s
		}
		return out
	}
	weekLabel := func(n int) string { return strings.ReplaceAll(r.Week, "{n}", fmt.Sprint(n)) }
	weeks := reportWeek(p, p.Step(1).AddDate(0, 0, -1))
	header := labels(r.SummaryLabels)
	for i := 1; i <= weeks; i++ {
		start := planner.Monday(p.Start()).AddDate(0, 0, 7*(i-1))
		end := start.AddDate(0, 0, 6)
		if start.Before(p.Start()) {
			start = p.Start()
		}
		if !end.Before(p.Step(1)) {
			end = p.Step(1).AddDate(0, 0, -1)
		}
		header = append(header, weekLabel(i)+" ("+start.Format("1/2")+"–"+end.Format("1/2")+")")
		summary.widths = append(summary.widths, 23)
	}
	summary.rows = [][]any{{p.Label() + " · " + r.Summary}, header}
	detail.rows = [][]any{{p.Label() + " · " + r.Details}, labels(r.DetailLabels)}
	overview.rows = [][]any{{p.Label() + " · " + r.Overview}, {r.DetailLabels[0], r.SummaryLabels[0], r.TaskList}}
	final.rows = [][]any{{r.Final}, {p.Label()}}
	for _, line := range strings.Split(r.Text, "\n") {
		final.rows = append(final.rows, []any{line})
	}
	for g, name := range planner.SortedNames(groups) {
		list := groups[name]
		days := planner.Effort(list)
		totals := []any{name, len(list), days * 8, days}
		hours := make([]float64, weeks)
		detail.rows = append(detail.rows, []any{name})
		var lines []string
		for i, task := range list {
			week := reportWeek(p, task.Done)
			hours[week-1] += task.Days * 8
			detail.rows = append(detail.rows, []any{i + 1, task.Title(), task.Days * 8, task.Days, weekLabel(week), date(task.Plan), strings.Join([]string{date(task.Done), task.Owner, task.Category()}, " · ")})
			lines = append(lines, fmt.Sprintf("%d. %s/%s", i+1, task.Title(), planner.Days(task.Days)))
		}
		for _, v := range hours {
			totals = append(totals, math.Round(v*1e8)/1e8)
		}
		summary.rows = append(summary.rows, totals)
		for i := 0; i < len(lines); i += 15 {
			overview.rows = append(overview.rows, []any{g + 1, name, strings.Join(lines[i:min(i+15, len(lines))], "\n")})
		}
	}
	return workbookZip([]reportSheet{summary, detail, overview, final})
}

func workbookZip(sheets []reportSheet) ([]byte, error) {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	parts := map[string]string{
		"_rels/.rels":   `<Relationships xmlns="` + packageRel + `"><Relationship Id="rId1" Type="` + officeRel + `/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		"xl/styles.xml": `<styleSheet xmlns="` + spreadsheetNS + `"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF086C5D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
	}
	types := `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
	book := `<workbook xmlns="` + spreadsheetNS + `" xmlns:r="` + officeRel + `"><sheets>`
	rels := `<Relationships xmlns="` + packageRel + `"><Relationship Id="styles" Type="` + officeRel + `/styles" Target="styles.xml"/>`
	for i, s := range sheets {
		content, err := s.content()
		if err != nil {
			return nil, err
		}
		path := fmt.Sprintf("worksheets/sheet%d.xml", i+1)
		parts["xl/"+path] = content
		types += `<Override PartName="/xl/` + path + `" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
		book += fmt.Sprintf(`<sheet name="%s" sheetId="%d" r:id="rId%d"/>`, escapedCell(s.name), i+1, i+1)
		rels += fmt.Sprintf(`<Relationship Id="rId%d" Type="%s/worksheet" Target="%s"/>`, i+1, officeRel, path)
	}
	parts["[Content_Types].xml"] = types + `</Types>`
	parts["xl/workbook.xml"] = book + `</sheets></workbook>`
	parts["xl/_rels/workbook.xml.rels"] = rels + `</Relationships>`
	for path, text := range parts {
		w, err := z.Create(path)
		if err != nil {
			return nil, err
		}
		if _, err = w.Write([]byte(xml.Header + text)); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
