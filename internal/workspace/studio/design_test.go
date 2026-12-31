package studio

import (
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/assistant"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/HKMV/hopper/internal/workspace/tasks"
	"github.com/HKMV/hopper/internal/workspace/testdb"
	"github.com/nsgo-dev/nsgo/core"
)

func TestDesignPayloadScope(t *testing.T) {
	w := New(testdb.Seed(t, store.Records{Projects: []string{"internal-project"}, People: []string{"private-person"}}), nil, "", core.Secrets{})
	d := tasks.Draft{Text: "order text", Source: "private-source", SourcePerson: "private-collector", Design: "other drafts"}
	r := requestData{Kind: "requirements"}
	body := w.DesignPayload(d, r)
	if !strings.Contains(body, d.Text) || strings.Contains(body, d.Source) || strings.Contains(body, d.SourcePerson) || strings.Contains(body, d.Design) || strings.Contains(body, "internal-project") || strings.Contains(body, "private-person") {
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
	d := tasks.Draft{Text: "Filter orders by lot", Headline: "Manual"}
	proposal := assistant.Suggestion{Title: "Overwrite", Project: "unknown", Evidence: map[string]string{"title": "lot", "project": "orders"}}
	if len(filterFields(store.Records{}, d, proposal)) != 0 {
		t.Fatal("AI replaced an existing title or invented a project")
	}
	d.Headline = ""
	proposal.Evidence["title"] = "invented quote"
	if len(filterFields(store.Records{}, d, proposal)) != 0 {
		t.Fatal("missing supporting evidence")
	}
	proposal.Evidence["title"] = "lot"
	if len(filterFields(store.Records{}, d, proposal)) != 1 {
		t.Fatal("missing supported title")
	}
}

func TestDesignHistoryStaysLocal(t *testing.T) {
	w := New(new(store.Session), nil, "", core.Secrets{})
	d := tasks.Draft{Text: "order", Design: `{"requirements":{"history":[{"body":"LOCAL_HISTORY"}],"undo":{"body":"LOCAL_DRAFT"}}}`}
	data := w.DesignPayload(d, requestData{Kind: "requirements", Language: "en", Previous: "current"})
	if !strings.Contains(data, "current") || strings.Contains(data, "LOCAL_") {
		t.Fatal(data)
	}
}
