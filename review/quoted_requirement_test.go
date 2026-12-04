package review

import (
	"testing"
)

func TestChangesVerdictAcceptsSerializedRequirementQuote(t *testing.T) {
	const requirement = "The login command says it \"opens a browser\"."
	for _, tc := range []struct {
		name, message, severity string
		wantProblem             bool
	}{
		{"plain quote", `Unmet: The login command says it "opens a browser".`, "blocking", false},
		{"serialized quote", `Unmet: "The login command says it \"opens a browser\"."`, "blocking", false},
		{"changed wording", `Unmet: "The login command says it \"opens a terminal\"."`, "blocking", true},
		{"partial quote", `The login command says it`, "blocking", true},
		{"note only", `Unmet: "The login command says it \"opens a browser\"."`, "note", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := &run{}
			args := map[string]any{"requirements": []any{map[string]any{
				"requirement": requirement, "evidence": "none", "ref": "", "met": false,
			}}}
			got, problems, err := r.requirements(args, "changes", []map[string]any{{
				"path": "login.txt", "line": 1, "severity": tc.severity, "message": tc.message,
			}}, nil)
			if err != nil || (len(problems) > 0) != tc.wantProblem || len(got) != 1 || got[0].Met {
				t.Fatalf("requirements=%v problems=%v err=%v", got, problems, err)
			}
		})
	}
}

// TestRequirementsMergesDuplicateByIdentity pins that a requirement listed more than once (same
// identity) is merged into one stored requirement: met false wins, and the stored evidence and ref
// are those of an unmet entry, so merging never approves an unmet requirement.
func TestRequirementsMergesDuplicateByIdentity(t *testing.T) {
	const requirement = "The same applies to the native confirmation call."
	entry := func(evidence, ref string, met bool) map[string]any {
		return map[string]any{"requirement": requirement, "evidence": evidence, "ref": ref, "met": met}
	}
	quote := []map[string]any{{"path": "app.txt", "line": 1, "severity": "blocking", "message": "Unmet: " + requirement}}
	for _, tc := range []struct {
		name                  string
		entries               []any
		wantEvidence, wantRef string
	}{
		{"met first then unmet", []any{entry("test", "a_test.go", true), entry("probe", "b_test.go", false)}, "probe", "b_test.go"},
		{"unmet first then met", []any{entry("probe", "b_test.go", false), entry("test", "a_test.go", true)}, "probe", "b_test.go"},
		{"both unmet keeps first", []any{entry("probe", "b_test.go", false), entry("test", "a_test.go", false)}, "probe", "b_test.go"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := &run{}
			got, problems, err := r.requirements(map[string]any{"requirements": tc.entries}, "changes", quote, nil)
			if err != nil || len(problems) > 0 {
				t.Fatalf("problems=%v err=%v", problems, err)
			}
			if len(got) != 1 || got[0].Met || got[0].Evidence != tc.wantEvidence || got[0].Ref != tc.wantRef || got[0].Requirement != requirement {
				t.Fatalf("merged=%v", got)
			}
		})
	}
}
