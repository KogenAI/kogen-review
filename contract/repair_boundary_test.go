package contract

import (
	"testing"

	"github.com/KogenAI/kogen-review/review"
)

func TestValidateStructuredRepairBoundary(t *testing.T) {
	const reason = "app.txt is protected by the approved baseline; fixing this defect requires editing it."
	const finding = `{"path":"app.txt","line":1,"severity":"blocking","message":"The incorrect output needs a correction in this file, but the approved protection forbids that edit."}`
	const quoted = `{"path":"app.txt","line":1,"severity":"blocking","message":"` + reason + ` Nothing was edited."}`
	cases := []struct {
		name, args string
		accepted   bool
	}{
		{"paraphrase", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[` + finding + `]}`, false},
		{"quoted", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[` + quoted + `]}`, true},
		{"absent reason", `{"verdict":"changes","findings":[` + finding + `]}`, false},
		{"empty reason", `{"verdict":"changes","cannot_repair":"","findings":[` + finding + `]}`, false},
		{"whitespace reason", `{"verdict":"changes","cannot_repair":"  ","findings":[` + finding + `]}`, false},
		{"no findings", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[]}`, false},
		{"note only", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[{"path":"app.txt","line":1,"severity":"note","message":"protected"}]}`, false},
		{"missing path", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[{"line":1,"severity":"blocking","message":"protected"}]}`, false},
		{"missing line", `{"verdict":"changes","cannot_repair":"` + reason + `","findings":[{"path":"app.txt","severity":"blocking","message":"protected"}]}`, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in, h := newReview(t)
			args := decodeArgs(t, tc.args)
			verdict, problems, err := review.Validate(in, h, args, nil)
			if err != nil {
				t.Fatal(err)
			}
			if tc.accepted {
				if verdict == nil || len(problems) != 0 {
					t.Fatalf("expected acceptance, got %v, %v", verdict, problems)
				}
				if verdict.Verdict != "changes" || verdict.CannotRepair != reason {
					t.Fatalf("unexpected verdict: %+v", verdict)
				}
				deepEq(t, "preserved findings", verdict.Findings, []map[string]any{decodeArgs(t, quoted)})
			} else if verdict != nil || len(problems) == 0 {
				t.Fatalf("expected rejection, got %v, %v", verdict, problems)
			}
		})
	}
}
