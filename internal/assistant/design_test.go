package assistant

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func TestRequirementsEvidence(t *testing.T) {
	raw := `{
 "body":"# 批次查询\nR1：明细命中时整单仅出现一次。",
 "questions":["  导出也用同一筛选吗？  ","保留其他过滤条件吗？"],
 "title":" 发货单批次查询 ","owner":"林工","project":"ERP","module":"发货","days":0.5,"plan":"2026-03-02",
 "evidence":{"title":"批次查询","project":" ERP ","module":"发货","days":"半天","plan":"下周一","text":"untrusted"}
 }`
	suggestion, err := Parse("requirements", " \n```json\r\n"+raw+"\r\n``` ")
	if err != nil {
		t.Fatal(err)
	}
	if suggestion.Title != "发货单批次查询" || suggestion.Project != "ERP" || suggestion.Module != "发货" || suggestion.Owner != "" || suggestion.Days != "0.5" || suggestion.Plan != "2026-03-02" || suggestion.Evidence["project"] != "ERP" || len(suggestion.Evidence) != 5 || !slices.Equal(suggestion.Questions, []string{"导出也用同一筛选吗？", "保留其他过滤条件吗？"}) {
		t.Fatalf("unexpected suggestions: %+v", suggestion)
	}
	for _, kind := range []string{"technical", "ux"} {
		design, err := Parse(kind, raw)
		if err != nil || design.Body != suggestion.Body || design.Project != "" || design.Title != "" || len(design.Questions) != 0 || design.Spec != "" {
			t.Fatalf("%s should deliver just the linked design: %+v %v", kind, design, err)
		}
	}
}

func TestDesignContract(t *testing.T) {
	for _, kind := range []string{"requirements", "technical", "ux", "ui"} {
		if !strings.Contains(Prompt(kind), "R1") || !strings.Contains(Prompt(kind), "body") {
			t.Errorf("missing schema guidance: %s", kind)
		}
	}
	if Prompt("invalid") != "" {
		t.Fatal("unexpected operation accepted")
	}
	for _, tc := range []struct{ kind, raw string }{
		{"other", `{"body":"R1"}`},
		{"technical", `{"body":"missing references"}`},
		{"ux", `{"body":"XR10A"}`},
		{"ui", `{"body":"R1"}`},
		{"requirements", `{"body":"R1", "questions":["A","B","C","D"]}`},
		{"requirements", `{"body":"R1", "questions":["   "]}`},
		{"requirements", `{"body":"R1"}{"body":"R2"}`},
		{"requirements", `{"body":null}`},
		{"requirements", "```json\n{\"body\":\"R1\"}"},
		{"requirements", strings.Repeat("a", 513<<10)},
		{"ux", "invalid output containing private input"},
	} {
		got, err := Parse(tc.kind, tc.raw)
		if err == nil || err.Error() != "ai.invalid" || got.Body != "" {
			t.Errorf("%s expected safe rejection, got %+v %v", tc.kind, got, err)
		}
	}
}

const listSpec = `{"template":"list","title":"发货单","fields":["单号","批次"],"rows":[["A","B01"],["B","B02"]],"action":"筛选"}`

func TestPreviewRoundTrip(t *testing.T) {
	for _, kind := range []string{"list", "detail", "form"} {
		spec := strings.Replace(listSpec, "list", kind, 1)
		got, err := Parse("ui", `{"body":"页面关联R1和R2。","spec":`+spec+`}`)
		if err != nil || !ValidSpec(got.Spec) {
			t.Fatalf("%s: %+v %v", kind, got, err)
		}
		var p previewSpec
		if err = json.Unmarshal([]byte(got.Spec), &p); err != nil || p.Template != kind || p.Rows[1][0] != "B" {
			t.Fatalf("malformed output: %v", err)
		}
	}
}

func TestRejectUnsafeOrMalformedPreview(t *testing.T) {
	for _, bad := range []string{
		"null", listSpec + `{}`, `{"template":"list"}`,
		strings.Replace(listSpec, "list", "html", 1),
		strings.Replace(listSpec, "单号", "批次", 1),
		strings.Replace(listSpec, "B01", `\u003cscript\u003e`, 1),
		strings.Replace(listSpec, "B01", "JaVaScript:alert(1)", 1),
		strings.Replace(listSpec, "B01", strings.Repeat("x", 161), 1),
		strings.Replace(listSpec, `,"B01"`, "", 1),
		strings.Replace(listSpec, `"B01"`, `null`, 1),
		strings.Replace(listSpec, `"B01"`, `{"onClick":"write"}`, 1),
		strings.Replace(listSpec, `"B01"`, `"1","2","3","4","5","6"`, 1),
		strings.Replace(listSpec, `"单号"`, `"1","2","3","4","5","6"`, 1),
		strings.Replace(listSpec, `["A","B01"],`, strings.Repeat(`["A","B01"],`, 8), 1),
		strings.Replace(listSpec, `"action":`, `"onClick":"erase","action":`, 1),
	} {
		if ValidSpec(bad) {
			t.Errorf("manual edit accepted %q", bad)
		}
		if _, err := Parse("ui", `{"body":"R1","spec":`+bad+`}`); err == nil || err.Error() != "ai.invalid" {
			t.Errorf("generated spec accepted %q", bad)
		}
	}
}
