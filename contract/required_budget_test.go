package contract

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-coordinator/route"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-review/review"
	"github.com/KogenAI/kogen-verification/verify"
)

// A real native read made on the first post-target request must have an
// opportunity to reach the model before the unchanged unread count is a stall.
func TestWorkingTargetAllowsPendingReadDelivery(t *testing.T) {
	in, base := newReview(t)
	h := &readsEnv{fakeEnv: base}
	for range 12 {
		h.answers = append(h.answers, answer(call("ordinary", "list_files", `{"path":"."}`)))
	}
	h.answers = append(h.answers,
		answer(call("required", "read_file", `{"path":"app.txt"}`)),
		submitReview(approve))
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "verdict", res.Record.Verdict, "approve")
	eq(t, "requests", len(h.requests), 14)
	eq(t, "boundary tool", h.requests[11].ForceTool, "")
	eq(t, "read tool", h.requests[12].ForceTool, "read_file")
	eq(t, "ordinary tool choice after delivery", h.requests[13].ForceTool, "")
	input := h.requests[12].Input
	last := input[len(input)-1].(map[string]any)
	if !strings.Contains(last["content"].(string), "call read_file on a") {
		t.Fatalf("stalled-read prompt: %v", last)
	}
	if strings.Contains(fmt.Sprint(h.requests[13].Input), "Call submit_review.") {
		t.Fatal("working target still instructs a verdict after source delivery")
	}
	// Both answers are real model turns, not a verdict accepted before delivery.
	eq(t, "unused answers", len(h.answers), 0)
}

// Tool activity without a newly delivered required part cannot extend the target
// indefinitely, even when the route obeys forced tool choice with irrelevant reads.
func TestWorkingTargetBoundsIrrelevantReads(t *testing.T) {
	in, h := newReview(t)
	h.unread = []string{"required-part"}
	for range 17 {
		h.answers = append(h.answers, &provider.Response{Items: []map[string]any{
			call("irrelevant", "read_file", `{"path":"app.txt"}`),
		}})
	}
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	stop := wantError(t, "stall", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("missing invalid-review record")
	}
	eq(t, "reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	eq(t, "requests", len(h.requests), 17)
	deepEq(t, "stop diagnosis", stop.Lines, res.Invalid.Problems)
	saved, err := review.DecodeSession(h.saves[len(h.saves)-1].Session)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(fmt.Sprint(saved.Input), stop.Lines[0]) {
		t.Fatal("checkpoint lost the reason required delivery stalled")
	}
}

type budgetResetEnv struct {
	*readsEnv
	requestsSeen int
	forces       []string
	inputs       [][]any
	refuseAt     []int
	interruptAt  int
}

func (h *budgetResetEnv) Request(ctx context.Context, r review.Request) (*provider.Response, []any, error) {
	h.requestsSeen++
	h.forces = append(h.forces, r.ForceTool)
	h.inputs = append(h.inputs, r.Input)
	if slices.Contains(h.refuseAt, h.requestsSeen) {
		return nil, nil, sys.Fail("candidate", "context_budget_exceeded", "not sent", 1)
	}
	if h.requestsSeen == h.interruptAt {
		return nil, nil, context.Canceled
	}
	return h.fakeEnv.Request(ctx, r)
}

func TestWorkingTargetResetRecomputesPendingReadGuidance(t *testing.T) {
	in, base := newReview(t)
	h := &budgetResetEnv{readsEnv: &readsEnv{fakeEnv: base}, refuseAt: []int{14}}
	for range 12 {
		h.answers = append(h.answers, answer(call("ordinary", "list_files", `{"path":"."}`)))
	}
	h.answers = append(h.answers, answer(call("read1", "read_file", `{"path":"app.txt"}`)), answer(call("read2", "read_file", `{"path":"app.txt"}`)), submitReview(approve))
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "verdict", res.Record.Verdict, "approve")
	eq(t, "pending delivery leaves tool choice open", h.forces[13], "")
	eq(t, "reset retry guidance", h.forces[14], "read_file")
	last := h.inputs[14][len(h.inputs[14])-1].(map[string]any)
	if !strings.Contains(last["content"].(string), "call read_file on a") {
		t.Fatalf("reset prompt: %v", last)
	}
}

// Delivery buys no exception for a verdict with a separate validation problem.
// The ceiling fixture still has part b unread when the read of a reaches the model.
func TestWorkingTargetDeliveryDoesNotExcuseOtherVerdictProblems(t *testing.T) {
	in, h := newCeilingReview(t, 0)
	const invalid = `{"verdict":"changes","findings":[]}`
	h.answers = append(h.answers, submitReview(invalid))
	for range 11 {
		h.answers = append(h.answers, answer(call("ordinary", "list_files", `{"path":"."}`)))
	}
	h.answers = append(h.answers,
		answer(call("required", "read_file", `{"path":"app.txt"}`)),
		submitReview(invalid), submitReview(invalid), submitReview(invalid))
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	wantError(t, "unrelated validation problem", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("missing invalid-review record")
	}
	eq(t, "reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	deepEq(t, "both validation problems", res.Invalid.Problems, []string{
		"a changes verdict needs at least one blocking finding. Add a finding with severity blocking, or submit an approve verdict",
		"1 pinned part(s) unread; read them before a verdict; incomplete delivery is not a candidate defect; use read_file on b",
	})
}

// Another prose turn can be a delivery turn, even when it exhausts the unread
// inventory and the previous prose turn already used the ordinary reminder.
func TestWorkingTargetFinalPrefillArrivesOnProse(t *testing.T) {
	in, base := newReview(t)
	h := &prefillBudgetEnv{readsEnv: &readsEnv{fakeEnv: base}}
	for range 12 {
		h.answers = append(h.answers, answer(call("ordinary", "list_files", `{"path":"."}`)))
	}
	h.answers = append(h.answers, prose("not yet"), prose("now read"), submitReview(approve))
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "verdict", res.Record.Verdict, "approve")
	eq(t, "judged tree", res.Record.Tree, in.Evidence.Pass.Tree)
	eq(t, "prose reminder", h.requests[13].ForceTool, "read_file")
	eq(t, "final delivery leaves tool choice open", h.requests[14].ForceTool, "")
}

type prefillBudgetEnv struct{ *readsEnv }

const requiredPrefill = "fixture source prefill"

func (h *prefillBudgetEnv) Prefill(_ project.Role, _ string, _, input []any) ([]any, error) {
	if len(h.requests) == 13 {
		return append(slices.Clone(input), map[string]any{"role": "user", "content": requiredPrefill}), nil
	}
	return input, nil
}

func (h *prefillBudgetEnv) Unread(input []any) ([]string, error) {
	pending := false
	for _, item := range input {
		m, _ := item.(map[string]any)
		if pending && m["role"] == "assistant" {
			return nil, nil
		}
		if m["role"] == "user" && m["content"] == requiredPrefill {
			pending = true
		}
	}
	return h.readsEnv.Unread(input)
}

func (h *prefillBudgetEnv) Request(ctx context.Context, r review.Request) (*provider.Response, []any, error) {
	input, err := r.Prefill(r.Input)
	if err != nil {
		return nil, nil, err
	}
	r.Input = input
	return h.fakeEnv.Request(ctx, r)
}

func TestWorkingTargetBoundsLostPendingReadsAcrossResume(t *testing.T) {
	in, base := newReview(t)
	h := &budgetResetEnv{readsEnv: &readsEnv{fakeEnv: base}, refuseAt: []int{15, 18}, interruptAt: 16}
	for range 12 {
		h.answers = append(h.answers, answer(call("ordinary", "list_files", `{"path":"."}`)))
	}
	// Spend the first correction, then offer the same required read after each
	// lost batch. Neither the resets nor the interruption deliver it, so the
	// remaining corrections are spent on refused verdicts and the cap ends it.
	h.answers = append(h.answers, submitReview(approve))
	for _, id := range []string{"first", "replacement"} {
		h.answers = append(h.answers, answer(call(id, "read_file", `{"path":"app.txt"}`)))
	}
	h.answers = append(h.answers, submitReview(approve), submitReview(approve), submitReview(approve))
	ctx := context.Background()
	_, err := (review.Independent{}).Review(ctx, in, h)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("interrupted review: %v", err)
	}
	in.Checkpoint = &h.saves[len(h.saves)-1]
	res, err := (review.Independent{}).Resume(ctx, in, h)
	wantError(t, "repeated lost output", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("missing invalid-review record")
	}
	eq(t, "reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	eq(t, "rejected verdicts", res.Invalid.RejectedVerdict, 4)
	eq(t, "resets", len(eventsNamed(t, base, "review_window_reset")), 2)
	eq(t, "unused answers", len(h.answers), 0)
	deepEq(t, "read guidance restored after lost batches", h.forces[14:], []string{
		"", "read_file", "", "", "read_file", "read_file", "read_file",
	})
}

// deliveringEnv pins required parts as gitignored run-folder files and serves an actor that
// follows only the most recent unread guidance, reading one named part per response. It models
// the pinned-source delivery pattern: while reads advance, a stale unread list makes the actor
// re-read a part it already has instead of the parts still missing.
type deliveringEnv struct {
	*fakeEnv
	parts []string
}

var deliveryPartHint = regexp.MustCompile(`\.kogen/local/runs/fixture-run/part-[a-z]\.txt`)

func (h *deliveringEnv) delivered(input []any) map[string]bool {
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
	return have
}

func (h *deliveringEnv) Unread(input []any) ([]string, error) {
	have := h.delivered(input)
	var missing []string
	for _, p := range h.parts {
		if !have[p] {
			missing = append(missing, p)
		}
	}
	return missing, nil
}

func (h *deliveringEnv) Request(ctx context.Context, r review.Request) (*provider.Response, []any, error) {
	input, err := r.Prefill(r.Input)
	if err != nil {
		return nil, nil, err
	}
	h.requests = append(h.requests, r)
	if len(h.requests) <= 12 {
		return answer(call(fmt.Sprint("list", len(h.requests)), "list_files", `{"path":"."}`)), input, nil
	}
	have := h.delivered(input)
	missing := 0
	for _, p := range h.parts {
		if !have[p] {
			missing++
		}
	}
	if missing == 0 {
		return submitReview(approve), input, nil
	}
	// Follow just the most recent unread directions; read the first part they name.
	for i := len(input) - 1; i >= 0; i-- {
		m, _ := input[i].(map[string]any)
		s, _ := m["content"].(string)
		if s == "" {
			s, _ = m["output"].(string)
		}
		if strings.Contains(s, "Pinned source catalog:") {
			continue
		}
		if strings.Contains(s, "unread") {
			if paths := deliveryPartHint.FindAllString(s, -1); len(paths) > 0 {
				a, _ := json.Marshal(map[string]string{"path": paths[0]})
				return answer(call(fmt.Sprint("read", len(h.requests)), "read_file", string(a))), input, nil
			}
		}
	}
	return prose("which parts remain?"), input, nil
}

// While required parts are being delivered after the working target, every request carries the
// current unread inventory as a non-forcing notice, so the reviewer reads the parts still missing
// rather than re-reading a stale earlier list. Request count alone never forces a tool choice.
// This reproduces the pinned-source stop where stale guidance spent the rejection allowance.
func TestWorkingTargetCarriesCurrentUnreadInventoryWhileDelivering(t *testing.T) {
	in, base := newReview(t)
	h := &deliveringEnv{fakeEnv: base}
	for _, name := range []string{"a", "b", "c"} {
		p := filepath.Join(in.Run.Dir, "part-"+name+".txt")
		writeFile(t, p, "candidate "+name+"\n")
		h.parts = append(h.parts, ".kogen/local/runs/fixture-run/part-"+name+".txt")
	}
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "verdict", res.Record.Verdict, "approve")
	eq(t, "exact tree", res.Record.Tree, in.Evidence.Pass.Tree)
	eq(t, "requests", len(h.requests), 16)
	// The second post-target request is delivering (part a read), not stalled: its guidance is
	// the current unread inventory (b and c, not the delivered a) and forces no tool.
	eq(t, "delivering request open", h.requests[13].ForceTool, "")
	last := h.requests[13].Input[len(h.requests[13].Input)-1].(map[string]any)
	text := last["content"].(string)
	if !strings.Contains(text, "part-b.txt") || !strings.Contains(text, "part-c.txt") || strings.Contains(text, "part-a.txt") {
		t.Fatalf("stale unread inventory: %q", text)
	}
}

type progressResetEnv struct {
	*deliveringEnv
	calls  int
	forces []string
	inputs [][]any
}

func (h *progressResetEnv) Request(ctx context.Context, r review.Request) (*provider.Response, []any, error) {
	h.calls++
	h.forces = append(h.forces, r.ForceTool)
	h.inputs = append(h.inputs, r.Input)
	if h.calls == 16 {
		return nil, nil, context.Canceled
	}
	if h.calls == 15 {
		return nil, nil, sys.Fail("candidate", "context_budget_exceeded", "not sent", 1)
	}
	if h.calls == 14 {
		input, err := r.Prefill(r.Input)
		if err != nil {
			return nil, nil, err
		}
		h.requests = append(h.requests, r)
		return answer(call("new-list", "list_files", `{"path":"."}`)), input, nil
	}
	return h.deliveringEnv.Request(ctx, r)
}

func TestResetKeepsProgressInventoryNonforcing(t *testing.T) {
	in, base := newReview(t)
	h := &progressResetEnv{deliveringEnv: &deliveringEnv{fakeEnv: base}}
	for _, name := range []string{"a", "b", "c"} {
		writeFile(t, filepath.Join(in.Run.Dir, "part-"+name+".txt"), "candidate "+name+"\n")
		h.parts = append(h.parts, ".kogen/local/runs/fixture-run/part-"+name+".txt")
	}
	_, err := (review.Independent{}).Review(context.Background(), in, h)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected interruption: %v", err)
	}
	eq(t, "refused request open", h.forces[14], "")
	eq(t, "reset retry open", h.forces[15], "")
	text := fmt.Sprint(h.inputs[15])
	if !strings.Contains(text, "part-b.txt") || !strings.Contains(text, "part-c.txt") || strings.Contains(text, "part-a.txt") {
		t.Fatalf("reset inventory: %s", text)
	}
}

type focusResetEnv struct {
	*fakeEnv
	calls   int
	refusal int
	forces  []string
}

func (h *focusResetEnv) Request(ctx context.Context, r review.Request) (*provider.Response, []any, error) {
	h.calls++
	h.forces = append(h.forces, r.ForceTool)
	if h.calls == h.refusal {
		return nil, nil, sys.Fail("candidate", "context_budget_exceeded", "not sent", 1)
	}
	return h.fakeEnv.Request(ctx, r)
}

func TestReopenFocusRestrictionSurvivesReset(t *testing.T) {
	for _, refusal := range []int{1, 2} {
		t.Run(fmt.Sprint(refusal), func(t *testing.T) {
			in, base := newReview(t)
			pass := greenPass()
			raw, err := evidenceOnlyStopSession().Encode()
			if err != nil {
				t.Fatal(err)
			}
			in.Checkpoint = &review.Checkpoint{Stage: route.StageReviewVerify, Pass: &pass, Base: &pass, Session: raw}
			base.verifies = []verify.Pass{{N: 2, Clean: true, Green: true, Tree: greenTree}}
			base.answers = []*provider.Response{shellCall("cat app.txt"), submitReview(`{"verdict":"approve","findings":[],"requirements":[{"requirement":"R1","evidence":"probe","ref":"cat app.txt","met":true}]}`)}
			h := &focusResetEnv{fakeEnv: base, refusal: refusal}
			res, err := (review.Independent{}).Resume(context.Background(), in, h)
			if err != nil {
				t.Fatalf("%v: %+v", err, res.Invalid)
			}
			want := ""
			if refusal == 2 {
				want = "submit_review"
			}
			eq(t, "reset preserves request restriction", h.forces[refusal], want)
		})
	}
}
