// Package xlsx writes Hopper report workbooks using inline text and numeric cells.
package xlsx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"
)

// Small OOXML writer. Use inline strings even when user input starts with =, +,
// - or @. Excel must never interpret a pasted task or an AI draft as a formula.
const spreadsheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships"

// Sheet holds a report title row, a header row and the data that follows.
type Sheet struct {
	Name   string
	Widths []int
	Rows   [][]any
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

func (s Sheet) content() (string, error) {
	var b strings.Builder
	fmt.Fprintf(&b, `<worksheet xmlns="%s"><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>`, spreadsheetNS)
	for i, w := range s.Widths {
		fmt.Fprintf(&b, `<col min="%d" max="%d" width="%d" customWidth="1"/>`, i+1, i+1, w)
	}
	b.WriteString(`</cols><sheetData>`)
	for i, row := range s.Rows {
		style := 0
		if i < 2 || len(row) == 1 && len(s.Widths) > 1 {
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
	if len(s.Widths) > 1 {
		fmt.Fprintf(&b, `<mergeCells count="1"><mergeCell ref="A1:%s1"/></mergeCells>`, columnLabel(len(s.Widths)))
	}
	b.WriteString(`</worksheet>`)
	return b.String(), nil
}

// Encode writes sheets in order, freezing the first two rows of each sheet.
func Encode(sheets []Sheet) ([]byte, error) {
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
		book += fmt.Sprintf(`<sheet name="%s" sheetId="%d" r:id="rId%d"/>`, escapedCell(s.Name), i+1, i+1)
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
