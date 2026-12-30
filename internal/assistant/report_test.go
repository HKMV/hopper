package assistant

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
)

func TestReportCitationValidation(t *testing.T) {
	batch := ReportInput{Entries: []ReportEntry{{ID: 3}, {ID: 19}}}
	for _, bad := range []string{
		`{}`, `{"highlights":[]}`, `{"highlights":[{"text":"OK"}]}`,
		`{"highlights":[{"text":"  ","ids":[3]}]}`,
		`{"highlights":[{"text":"OK","ids":[3,3]}]}`,
		`{"highlights":[{"text":"OK","ids":[3]},{"text":"unknown","ids":[42]}]}`,
		`{"highlights":[{"text":"claimed #42","ids":[3]}]}`,
		`{"highlights":[{"text":"line\nline","ids":[3]}]}`,
		`{"highlights":[{"text":"OK","ids":[3]},{"text":"OK","ids":[19]}]}`,
		`{"highlights":[{"text":"` + strings.Repeat("字", 401) + `","ids":[3]}]}`,
	} {
		if got, err := parseHighlights(bad, batch); err != invalidReport || got != nil {
			t.Errorf("accepted %s", bad)
		}
	}
	got, err := parseHighlights("```json\n"+`{"highlights":[{"text":"  完成校验  ","ids":[3,19]}]}`+"\n```", batch)
	if err != nil || len(got) != 1 || got[0].Text != "完成校验" || !slices.Equal(got[0].TaskIDs, []int{3, 19}) {
		t.Fatal(got, err)
	}
}

func TestAnnualReportBatches(t *testing.T) {
	input := ReportInput{Period: "annual", Language: "English"}
	for i := 0; i < 101; i++ {
		input.Entries = append(input.Entries, ReportEntry{ID: 500 + i, Title: "Batch filter"})
	}
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct{ Messages []struct{ Content string } }
		var batch ReportInput
		if json.NewDecoder(r.Body).Decode(&req) != nil || len(req.Messages) != 2 || json.Unmarshal([]byte(req.Messages[1].Content), &batch) != nil || batch.Period != "annual" {
			t.Error("invalid request")
			w.WriteHeader(400)
			return
		}
		n := int(calls.Add(1))
		if n > 3 || len(batch.Entries) != []int{100, 1, 3}[n-1] || batch.Highlights != (n == 3) {
			t.Errorf("wrong batch %d", n)
			w.WriteHeader(400)
			return
		}
		response := []string{
			`{"highlights":[{"text":"A","ids":[500,555]},{"text":"B","ids":[555,599]}]}`,
			`{"highlights":[{"text":"C","ids":[600]}]}`,
			`{"highlights":[{"text":"Combined","ids":[1,2,3]}]}`,
		}[n-1]
		fmt.Fprintf(w, `{"choices":[{"message":{"content":%q}}]}`, response)
	}))
	defer server.Close()
	cfg := Config{Enabled: true, Model: "test", Endpoint: server.URL}
	items, err := Summarize(t.Context(), cfg, input)
	if err != nil || len(items) != 1 || !slices.Equal(items[0].TaskIDs, []int{500, 555, 599, 600}) || input.Calls() != 3 || calls.Load() != 3 {
		t.Fatal(items, err, calls.Load())
	}
	if input.Entries[0].ID != 500 || input.Highlights {
		t.Fatal("changed source")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if items, err = Summarize(ctx, cfg, input); err == nil || err.Error() != "ai.canceled" || items != nil || calls.Load() != 3 {
		t.Fatal(items, err)
	}
}
