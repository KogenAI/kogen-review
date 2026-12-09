package contract

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"testing"

	"github.com/KogenAI/kogen-executor/executor"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-review/review"
)

// fairPartsEnv is a scripted fakeEnv whose pinned parts become read as their read_file outputs
// reach the conversation: the unread inventory shrinks with delivered reads, so a refusal whose
// only problem is unread parts can be exempted by reading progress.
type fairPartsEnv struct {
	*fakeEnv
	parts []string
}

func (h *fairPartsEnv) Unread(input []any) ([]string, error) {
	have := map[string]bool{}
	ids := map[string]string{}
	for _, v := range input {
		m, _ := v.(map[string]any)
		id, _ := m["call_id"].(string)
		if m["name"] == "read_file" {
			var a struct{ Path string }
			s, _ := m["arguments"].(string)
			if json.Unmarshal([]byte(s), &a) == nil {
				ids[id] = a.Path
			}
		}
		if m["type"] == "function_call_output" {
			if p := ids[id]; p != "" {
				have[p] = true
			}
		}
	}
	var missing []string
	for _, p := range h.parts {
		if !have[p] {
			missing = append(missing, p)
		}
	}
	return missing, nil
}

// acceptedApprovals counts the run-log review events that recorded an accepted approve verdict.
// A refused submission never becomes an approval, so this is the number of approvals that came
// from a validation without problems.
func acceptedApprovals(h *fakeEnv) int {
	n := 0
	for _, e := range eventsNamed(h.t, h, "review") {
		if e["verdict"] == "approve" {
			n++
		}
	}
	return n
}

// TestNativeCorrectionBudgetOfThree pins that a refused verdict is sent back for correction up to
// three times: two missing-findings refusals each record a review_allowance rejected_verdict event
// (at rejections 1 and 2), and a third, valid verdict is accepted with no review_invalid stop and
// no refusal turned into an approval.
func TestNativeCorrectionBudgetOfThree(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	h.answers = []*provider.Response{
		submitReview(`{"verdict":"changes"}`),
		submitReview(`{"verdict":"changes"}`),
		submitReview(approve),
	}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	if err != nil {
		t.Fatalf("correction budget: %v", err)
	}
	eq(t, "correction budget verdict", res.Record.Verdict, "approve")
	if res.Invalid != nil {
		t.Fatalf("correction budget: unexpected invalid stop %+v", res.Invalid)
	}
	spent := eventsNamed(t, h, "review_allowance")
	eq(t, "correction budget allowance events", len(spent), 2)
	for i, ev := range spent {
		eq(t, "correction budget why", ev["why"], any("rejected_verdict"))
		eq(t, "correction budget rejection count", ev["rejected_verdicts"], any(i+1))
	}
	eq(t, "correction budget no invalid review event", len(eventsNamed(t, h, "review"))-acceptedApprovals(h), 0)
	eq(t, "correction budget accepted approvals", acceptedApprovals(h), 1)
}

// TestNativeRejectedVerdictCapBounds pins that the fourth consecutive refused verdict ends the
// review as candidate/review_invalid (rejected_verdict_exhausted) with rejected_verdicts 4 and no
// recorded verdict: the first three refusals are sent back, the fourth is not, and no refusal
// becomes an approval.
func TestNativeRejectedVerdictCapBounds(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	h.answers = []*provider.Response{
		submitReview(`{"verdict":"changes"}`),
		submitReview(`{"verdict":"changes"}`),
		submitReview(`{"verdict":"changes"}`),
		submitReview(`{"verdict":"changes"}`),
	}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	wantError(t, "cap bounds", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("cap bounds: missing invalid record")
	}
	eq(t, "cap bounds reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	eq(t, "cap bounds rejected verdicts", res.Invalid.RejectedVerdict, 4)
	eq(t, "cap bounds no recorded verdict", res.Record.Verdict, "")
	spent := eventsNamed(t, h, "review_allowance")
	eq(t, "cap bounds allowance events", len(spent), 3)
	var invalid []map[string]any
	for _, e := range eventsNamed(t, h, "review") {
		if e["verdict"] == "invalid" {
			invalid = append(invalid, e)
		}
	}
	eq(t, "cap bounds invalid events", len(invalid), 1)
	eq(t, "cap bounds event rejected verdicts", invalid[0]["rejected_verdicts"], any(4))
	eq(t, "cap bounds accepted approvals", acceptedApprovals(h), 0)
}

// TestNativeUnreadPartsProgressIsExempt pins that a changes verdict refused only for unread pinned
// parts does not consume a correction when reading makes progress: interleaved progressing reads
// keep the refusal exempt (unread_progress_exempt) and the verdict is accepted once the parts are
// read, with only the initial no-progress refusal spending an allowance.
func TestNativeUnreadPartsProgressIsExempt(t *testing.T) {
	t.Parallel()
	in, base := newReview(t)
	h := &fairPartsEnv{fakeEnv: base}
	for _, name := range []string{"a", "b", "c"} {
		p := "part-" + name + ".txt"
		writeFile(t, filepath.Join(in.Candidate.Root, p), "candidate "+name+"\n")
		h.parts = append(h.parts, p)
	}
	const changes = `{"verdict":"changes","cannot_repair":"The required correction is protected by the approved baseline.","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"The required correction is protected by the approved baseline."}]}`
	read := func(name string) *provider.Response {
		return answer(call("read-"+name, "read_file", `{"path":"part-`+name+`.txt"}`))
	}
	h.answers = []*provider.Response{
		submitReview(changes), read("a"),
		submitReview(changes), read("b"),
		submitReview(changes), read("c"),
		submitReview(changes),
	}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	wantError(t, "unread progress", err, "candidate", "review_blocked")
	if res.Invalid != nil {
		t.Fatalf("unread progress: unexpected invalid stop %+v", res.Invalid)
	}
	spent := eventsNamed(t, base, "review_allowance")
	eq(t, "unread progress events", len(spent), 3)
	eq(t, "initial refusal", spent[0]["why"], any("rejected_verdict"))
	for _, ev := range spent[1:] {
		eq(t, "unread progress why", ev["why"], any("unread_progress_exempt"))
	}
}

// TestNativeUnreadPartsNoProgressIsBounded pins that a verdict refused only for unread pinned parts
// with no reading progress consumes a correction each time and is bounded by the same cap: four
// such refusals end candidate/review_invalid (rejected_verdict_exhausted) with rejected_verdicts 4
// and no recorded verdict or approval.
func TestNativeUnreadPartsNoProgressIsBounded(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	h.unread = []string{"a", "b", "c"}
	h.answers = []*provider.Response{
		submitReview(approve), submitReview(approve), submitReview(approve), submitReview(approve),
	}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	wantError(t, "unread no progress", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("unread no progress: missing invalid record")
	}
	eq(t, "unread no progress reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	eq(t, "unread no progress rejected verdicts", res.Invalid.RejectedVerdict, 4)
	eq(t, "unread no progress no recorded verdict", res.Record.Verdict, "")
	eq(t, "unread no progress accepted approvals", acceptedApprovals(h), 0)
}

// Approvals refused solely for unread parts receive the same progress exemption.
func TestNativeUnreadApprovalProgressIsExempt(t *testing.T) {
	in, base := newReview(t)
	h := &fairPartsEnv{fakeEnv: base}
	for i, p := range []string{"app.txt", "deleted.txt", ".gitignore", ".kogen/intents/fixture/acceptance.feature"} {
		h.parts = append(h.parts, p)
		h.answers = append(h.answers, submitReview(approve), answer(call(fmt.Sprintf("read-%d", i), "read_file", `{"path":"`+p+`"}`)))
	}
	h.answers = append(h.answers, submitReview(approve))
	res, err := review.Independent{}.Review(context.Background(), in, h)
	if err != nil || res.Record.Verdict != "approve" {
		t.Fatalf("approval after progress: %v %+v", err, res.Invalid)
	}
	spent := eventsNamed(t, base, "review_allowance")
	eq(t, "approval progress events", len(spent), 4)
	eq(t, "first refusal", spent[0]["why"], any("rejected_verdict"))
	for _, ev := range spent[1:] {
		eq(t, "progress exemption", ev["why"], any("unread_progress_exempt"))
	}
}

func TestNativeUnreadChangesNoProgressIsBounded(t *testing.T) {
	in, h := newReview(t)
	h.unread = []string{"part"}
	const changes = `{"verdict":"changes","cannot_repair":"app.txt is protected","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"app.txt is protected"}]}`
	h.answers = []*provider.Response{submitReview(changes), submitReview(changes), submitReview(changes), submitReview(changes)}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	wantError(t, "unread changes no progress", err, "candidate", "review_invalid")
	if res.Invalid == nil || res.Invalid.Reason != "rejected_verdict_exhausted" || res.Invalid.RejectedVerdict != 4 {
		t.Fatalf("invalid: %+v", res.Invalid)
	}
	eq(t, "no verdict", res.Record.Verdict, "")
}

// TestExternalCorrectionShowsTheSubmittedVerdictsExample pins the exact feedback after a refused
// external verdict: the problems, then the valid example of the verdict the submission named
// (changes for changes; approve for approve, for no verdict and for an unsupported one), then the
// unchanged closing request.
func TestExternalCorrectionShowsTheSubmittedVerdictsExample(t *testing.T) {
	t.Parallel()
	const (
		approveJSON = `{"verdict":"approve","findings":[]}`
		changesJSON = `{"verdict":"changes","cannot_repair":"why scoped repair cannot proceed","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"the concrete defect"}]}`
		closing     = ". Submit a corrected structured verdict."
		missing     = `submit_review needs verdict (approve or changes) and a findings list; verdict must be approve or changes but was missing. A valid example: ` + approveJSON
	)
	for _, tc := range []struct{ name, submitted, want string }{
		{"changes", `{"verdict":"changes","findings":[{"path":"../outside.txt","line":1,"severity":"blocking","message":"m"}]}`,
			"Not a valid verdict: ../outside.txt is not a file of the repository. A valid example: " + changesJSON + closing},
		{"approve", `{"verdict":"approve","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"m"}]}`,
			"Not a valid verdict: an approve verdict cannot have blocking findings: app.txt:1. Set the blocking findings to severity note, or submit a changes verdict with at least one blocking finding. A valid example: " + approveJSON + closing},
		{"no verdict", `{"findings":[]}`,
			"Not a valid verdict: " + missing + ". A valid example: " + approveJSON + closing},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			in, h := newReview(t)
			x := &fakeExecutor{t: t, results: []executor.RoundResult{structured(tc.submitted), structured(approveJSON)}}
			if _, err := review.NewExternal(x, externalDescriptor(), 4).Review(context.Background(), in, h); err != nil {
				t.Fatal(err)
			}
			eq(t, "example rounds", len(x.inputs), 2)
			eq(t, "example feedback", x.inputs[1].Feedback, tc.want)
		})
	}
}
