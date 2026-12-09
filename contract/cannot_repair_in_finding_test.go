package contract

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-review/review"
)

// TestNativeCannotRepairMustBeInBlockingFinding drives the native review through its public entry
// point: a changes verdict is refused unless its trimmed cannot_repair reason appears, ignoring
// case, in the message of a blocking finding, and a corrected submission is then recorded. A
// recorded changes verdict ends the review as candidate/review_blocked.
func TestNativeCannotRepairMustBeInBlockingFinding(t *testing.T) {
	const reason = "the protected fixture forbids the fix"
	quote := func(s string) string {
		b, _ := json.Marshal(s)
		return string(b)
	}
	verdict := func(cannot string, findings ...string) string {
		return `{"verdict":"changes","cannot_repair":` + quote(cannot) + `,"findings":[` + strings.Join(findings, ",") + `]}`
	}
	finding := func(severity, message string) string {
		return `{"path":"app.txt","line":1,"severity":"` + severity + `","message":` + quote(message) + `}`
	}
	unquoted := verdict(reason, finding("blocking", "the output is wrong"))
	good := "Since " + reason + ", it stays"
	cases := []struct {
		name    string
		answers []string
		refused int    // verdict-not-accepted progress lines
		message string // the message of the one recorded finding
	}{
		{"reason in no finding", []string{unquoted, verdict(reason, finding("blocking", good))}, 1, good},
		{"reason only in a note", []string{verdict(reason, finding("blocking", "the output is wrong"), finding("note", "Because "+reason+", nothing was edited")), verdict(reason, finding("blocking", good))}, 1, good},
		{"quoted in a blocking message, any case", []string{verdict(reason, finding("blocking", "The Protected Fixture Forbids The Fix, so it stays"))}, 0, "The Protected Fixture Forbids The Fix, so it stays"},
		{"whole message", []string{verdict(reason, finding("blocking", reason))}, 0, reason},
		{"trimmed reason", []string{verdict("  "+reason+" \t", finding("blocking", good))}, 0, good},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in, h := newReview(t)
			for _, a := range tc.answers {
				h.answers = append(h.answers, submitReview(a))
			}
			res, err := review.Independent{}.Review(context.Background(), in, h)
			wantError(t, tc.name, err, "candidate", "review_blocked")
			if res.Invalid != nil {
				t.Fatalf("%s: unexpected invalid stop %+v", tc.name, res.Invalid)
			}
			refused := 0
			for _, line := range h.progress {
				if strings.HasPrefix(line, "kogen: review 1: verdict not accepted") {
					refused++
				}
			}
			eq(t, tc.name+" refusals", refused, tc.refused)
			eq(t, tc.name+" requests", len(h.requests), len(tc.answers))
			if tc.refused > 0 {
				b, err := json.Marshal(h.requests[1].Input)
				if err != nil {
					t.Fatal(err)
				}
				if feedback := string(b); !strings.Contains(feedback, "cannot_repair") || !strings.Contains(feedback, "blocking finding") {
					t.Fatalf("%s: feedback does not name cannot_repair and a blocking finding: %s", tc.name, feedback)
				}
			}
			eq(t, tc.name+" recorded verdict", res.Record.Verdict, "changes")
			eq(t, tc.name+" recorded findings", len(res.Record.Findings), 1)
			eq(t, tc.name+" recorded message", res.Record.Findings[0]["message"], any(tc.message))
		})
	}
}

// TestCannotRepairChecksRecordedFindings covers the per-severity recording boundary.
func TestCannotRepairChecksRecordedFindings(t *testing.T) {
	const reason = "protected fixture"
	finding := func(message string) map[string]any {
		return map[string]any{"path": "app.txt", "line": 1, "severity": "blocking", "message": message}
	}
	for _, tc := range []struct {
		name     string
		matchAt  int
		accepted bool
	}{
		{"matching second finding", 1, true},
		{"matching fiftieth finding", 49, true},
		{"matching dropped finding", 50, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			in, h := newReview(t)
			findings := make([]any, 51)
			for i := range findings {
				findings[i] = finding(fmt.Sprintf("unrelated issue %d", i))
			}
			findings[tc.matchAt] = finding("cannot fix: " + reason)
			v, problems, err := review.Validate(in, h, map[string]any{"verdict": "changes", "cannot_repair": reason, "findings": findings}, nil)
			if err != nil {
				t.Fatal(err)
			}
			if tc.accepted {
				if v == nil || len(problems) != 0 || len(v.Findings) != 50 || v.Findings[tc.matchAt]["message"] != "cannot fix: "+reason {
					t.Fatalf("expected recorded matching finding: verdict=%+v problems=%v", v, problems)
				}
			} else if v != nil || len(problems) != 1 || !strings.Contains(problems[0], "blocking finding") {
				t.Fatalf("expected refusal: verdict=%+v problems=%v", v, problems)
			}
		})
	}
}
