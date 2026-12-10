package contract

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-review/review"
)

const knowledgeHeading = "Knowledge for the Review phase"

func assertKnowledgeInput(t *testing.T, input []any, intent string, knowledge *string, excluded ...string) {
	t.Helper()
	count := 0
	intentPresent := false
	for _, item := range input {
		message, _ := item.(map[string]any)
		text, _ := message["content"].(string)
		if strings.Contains(text, intent) {
			intentPresent = true
		}
		if strings.Contains(text, knowledgeHeading) {
			count++
			if knowledge == nil {
				t.Error("knowledge heading present without review.md")
			} else {
				eq(t, "knowledge user role", message["role"], any("user"))
				eq(t, "knowledge full message", text, knowledgeHeading+"\n\n"+*knowledge)
			}
		}
		for _, other := range excluded {
			if strings.Contains(text, other) {
				t.Errorf("other phase's knowledge reached model: %q", other)
			}
		}
	}
	if !intentPresent {
		t.Error("Intent missing from conversation carrying knowledge")
	}
	want := 0
	if knowledge != nil {
		want = 1
	}
	eq(t, "knowledge message count", count, want)
}

func TestIndependentReviewKnowledgeReachesModelAndCheckpoints(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	knowledge := "Review principle: a breach is sent back.\nSecond line.\n\nLast paragraph, kept whole.\n"
	writeFile(t, filepath.Join(in.Candidate.Root, ".kogen/local/knowledge/review.md"), knowledge)
	h.answers = []*provider.Response{submitReview(`{"verdict":"approve","findings":[]}`)}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "knowledge review verdict", res.Record.Verdict, "approve")
	eq(t, "knowledge requests", len(h.requests), 1)
	assertKnowledgeInput(t, h.requests[0].Input, in.Intent.Text, &knowledge)
	for _, checkpoint := range h.saves {
		session, err := review.DecodeSession(checkpoint.Session)
		if err != nil {
			t.Fatal(err)
		}
		assertKnowledgeInput(t, session.Input, in.Intent.Text, &knowledge)
	}
}

func TestIndependentReviewWithoutKnowledgeCompletes(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	h.answers = []*provider.Response{submitReview(`{"verdict":"approve","findings":[]}`)}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "absent knowledge verdict", res.Record.Verdict, "approve")
	eq(t, "absent knowledge requests", len(h.requests), 1)
	assertKnowledgeInput(t, h.requests[0].Input, in.Intent.Text, nil)
}

func TestIndependentReviewKnowledgeExcludesOtherPhases(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	knowledge := "Review knowledge, kept whole.\n"
	shape := "SHAPE-ONLY-MARKER: shape knowledge\n"
	build := "BUILD-ONLY-MARKER: build knowledge\n"
	for name, text := range map[string]string{"review.md": knowledge, "shape.md": shape, "build.md": build} {
		writeFile(t, filepath.Join(in.Candidate.Root, ".kogen/local/knowledge", name), text)
	}
	h.answers = []*provider.Response{submitReview(`{"verdict":"approve","findings":[]}`)}
	res, err := review.Independent{}.Review(context.Background(), in, h)
	if err != nil {
		t.Fatal(err)
	}
	eq(t, "phase knowledge verdict", res.Record.Verdict, "approve")
	eq(t, "phase knowledge requests", len(h.requests), 1)
	assertKnowledgeInput(t, h.requests[0].Input, in.Intent.Text, &knowledge, shape, build)
}

func TestIndependentReviewKnowledgeReadErrorStopsBeforeModel(t *testing.T) {
	t.Parallel()
	in, h := newReview(t)
	path := filepath.Join(in.Candidate.Root, ".kogen/local/knowledge/review.md")
	if err := os.MkdirAll(path, 0o755); err != nil {
		t.Fatal(err)
	}
	_, err := review.Independent{}.Review(context.Background(), in, h)
	var readError *os.PathError
	if !errors.As(err, &readError) || readError.Path != path {
		t.Fatalf("knowledge read error: got %v, want path error for %s", err, path)
	}
	eq(t, "knowledge error requests", len(h.requests), 0)
}
