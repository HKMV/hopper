package workspace

import (
	"github.com/HKMV/hopper/internal/assistant"
	"strings"
	"testing"
)

func TestDesignPayloadScope(t *testing.T) {
	w := &Workspace{database: &database{data: records{Projects: []string{"internal-project"}, People: []string{"private-person"}}}}
	d := draft{Text: "order text", Source: "private-source", Design: "other drafts"}
	r := requestData{Kind: "requirements"}
	body := w.DesignPayload(d, r)
	if !strings.Contains(body, d.Text) || strings.Contains(body, d.Source) || strings.Contains(body, d.Design) || strings.Contains(body, "internal-project") || strings.Contains(body, "private-person") {
		t.Fatal("unexpected default disclosure")
	}
	r.Directory = true
	if !strings.Contains(w.DesignPayload(d, r), "private-person") {
		t.Fatal("missing opt-in directory")
	}
	r.Kind = "technical"
	if strings.Contains(w.DesignPayload(d, r), "private-person") {
		t.Fatal("directory included outside requirements")
	}
	r.Context = strings.Repeat("A", 180<<10)
	if w.DesignPayload(d, r) != "" {
		t.Fatal("oversize payload accepted")
	}
}

func TestProposalProtectsManualValues(t *testing.T) {
	d := draft{Text: "Filter orders by lot", Headline: "Manual"}
	proposal := assistant.Suggestion{Title: "Overwrite", Project: "unknown", Evidence: map[string]string{"title": "lot", "project": "orders"}}
	if len(filterFields(records{}, d, proposal)) != 0 {
		t.Fatal("AI replaced an existing title or invented a project")
	}
	d.Headline = ""
	proposal.Evidence["title"] = "invented quote"
	if len(filterFields(records{}, d, proposal)) != 0 {
		t.Fatal("missing supporting evidence")
	}
	proposal.Evidence["title"] = "lot"
	if len(filterFields(records{}, d, proposal)) != 1 {
		t.Fatal("missing supported title")
	}
}
