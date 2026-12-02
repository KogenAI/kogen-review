package contract

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-review/review"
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
	for range 15 {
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
	eq(t, "requests", len(h.requests), 15)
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
		submitReview(invalid))
	res, err := (review.Independent{}).Review(context.Background(), in, h)
	wantError(t, "unrelated validation problem", err, "candidate", "review_invalid")
	if res.Invalid == nil {
		t.Fatal("missing invalid-review record")
	}
	eq(t, "reason", res.Invalid.Reason, "rejected_verdict_exhausted")
	deepEq(t, "both validation problems", res.Invalid.Problems, []string{
		"a changes verdict needs at least one blocking finding",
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
	// Spend the ordinary rejection, then offer the same required read after
	// each lost batch. Neither the resets nor the interruption deliver it.
	h.answers = append(h.answers, submitReview(approve))
	for _, id := range []string{"first", "replacement", "repeat"} {
		h.answers = append(h.answers, answer(call(id, "read_file", `{"path":"app.txt"}`)))
	}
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
	eq(t, "resets", len(eventsNamed(t, base, "review_window_reset")), 2)
	eq(t, "unused answers", len(h.answers), 0)
	deepEq(t, "read guidance restored after lost batches", h.forces[14:], []string{
		"", "read_file", "", "", "read_file",
	})
}
