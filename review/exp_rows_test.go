package review

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func failingRun() *run {
	one := 1
	zero := 0
	return &run{sess: Session{ProbeRuns: []ProbeRun{
		{Ref: "p1", Command: "go test ./pkg", Status: &one},
		{Ref: "p2", Command: "go vet ./...", Status: &zero},
	}}}
}

func blockingFinding(msg string) []map[string]any {
	return []map[string]any{{"path": "a.go", "line": 1, "severity": "blocking", "message": msg}}
}

func TestExpRX001ChangesWithoutFailingCheckIsApproveWithNotes(t *testing.T) {
	r := failingRun()
	t.Setenv("KOGEN_EXP", "RX-001")
	if !expOn("RX-001") {
		t.Fatal("switch off")
	}
	v := Verdict{Verdict: "changes", Findings: blockingFinding("naming is unclear")}
	if r.blockingCitesFailure(v.Findings) {
		t.Fatal("no failing run is cited")
	}
	got := approveWithNotes(v)
	if got.Verdict != "approve" || got.Findings[0]["severity"] != "note" {
		t.Fatalf("got %+v", got)
	}
	if v.Findings[0]["severity"] != "blocking" {
		t.Fatal("input findings were mutated")
	}
	if !r.blockingCitesFailure(blockingFinding("`go test ./pkg` fails")) {
		t.Fatal("a cited failing run keeps the block")
	}
	if r.blockingCitesFailure(blockingFinding("`go vet ./...` passed but is odd")) {
		t.Fatal("a passing run is not a failure")
	}
}

func TestExpRX004ChangesNeedsFailingProbeCitation(t *testing.T) {
	args := func(msg string) map[string]any {
		return map[string]any{"verdict": "changes", "findings": []any{map[string]any{"path": "a.go", "line": 1, "severity": "blocking", "message": msg}}}
	}
	has := func(problems []string) bool {
		for _, p := range problems {
			if strings.Contains(p, "exited non-zero") {
				return true
			}
		}
		return false
	}
	check := func(on bool, msg string) bool {
		r := failingRun()
		r.external = true
		r.in.Candidate.Root = t.TempDir()
		if err := os.WriteFile(filepath.Join(r.in.Candidate.Root, "a.go"), []byte("package a\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		_, problems, _, _ := r.validateSubmission(args(msg), nil)
		return has(problems)
	}
	t.Setenv("KOGEN_EXP", "")
	if check(false, "style nit") {
		t.Fatal("unset: RX-004 must not apply")
	}
	t.Setenv("KOGEN_EXP", "RX-004")
	if !check(true, "style nit") {
		t.Fatal("RX-004: uncited blocking finding must be rejected")
	}
	if check(true, "go test ./pkg exited 1") {
		t.Fatal("RX-004: cited failing probe must pass this rule")
	}
}
