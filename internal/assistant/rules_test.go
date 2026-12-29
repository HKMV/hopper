package assistant

import (
	"slices"
	"testing"
)

func TestRuleRevision(t *testing.T) {
	original := "Scope\nR1 Exact match\nExample B01\nR2 Reset manually\nR10 No access"
	proposed := "Changed intro\nR1 Multiple batches\nExample B01, B02\nR2 Replacement"
	want := "Scope\nR1 Multiple batches\nExample B01, B02\nR2 Reset manually\nR10 No access"
	if got := MergeRule(original, proposed, "R1"); got != want {
		t.Fatal(got)
	}
	if !slices.Equal(ChangedRules(original, want), []string{"R1"}) || !KnownRules(want, "R2 R10") || KnownRules(want, "R3") {
		t.Fatal("incorrect rule references")
	}
	if MergeRule(original, proposed, "R10") != original {
		t.Fatal("missing block erased original")
	}
}
