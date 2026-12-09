// Command driver runs one scripted native review of a saved Git candidate over a fake provider
// and writes what it observed as one JSON object on stdout. Standard input is the plan:
// {"answers": [the arguments object of one submit_review call per model request]}.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-executor/core"
	"github.com/KogenAI/kogen-executor/executor"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-loop/tools"
	"github.com/KogenAI/kogen-review/review"
	"github.com/KogenAI/kogen-verification/verify"
)

type plan struct {
	Answers []json.RawMessage `json:"answers"`
}

// env is the review's Env: scripted model answers, no verification (the candidate's pass is
// green), the run log kept in memory.
type env struct {
	dir       string
	answers   []json.RawMessage
	requests  int
	feedbacks [][]string
	reviewed  []core.ReviewRecord
	progress  []string
}

// feedbackIn collects, in order, the strings of a request's input that are a refusal feedback: the
// tool output "invalid verdict:" of a refused submit_review call or a "Not a valid verdict" reminder.
func feedbackIn(v any, out *[]string) {
	switch x := v.(type) {
	case string:
		if strings.HasPrefix(x, "invalid verdict:") || strings.HasPrefix(x, "Not a valid verdict") {
			*out = append(*out, x)
		}
	case []any:
		for _, e := range x {
			feedbackIn(e, out)
		}
	case map[string]any:
		for _, e := range x {
			feedbackIn(e, out)
		}
	}
}

func (e *env) Request(_ context.Context, r review.Request) (*provider.Response, []any, error) {
	e.requests++
	raw, err := json.Marshal(r.Input)
	if err != nil {
		return nil, nil, err
	}
	var generic any
	if err := json.Unmarshal(raw, &generic); err != nil {
		return nil, nil, err
	}
	found := []string{}
	feedbackIn(generic, &found)
	e.feedbacks = append(e.feedbacks, found)
	if len(e.answers) == 0 {
		return nil, nil, fmt.Errorf("the scripted provider has no answer for request %d", e.requests)
	}
	args := e.answers[0]
	e.answers = e.answers[1:]
	return &provider.Response{Items: []map[string]any{{
		"type": "function_call", "call_id": fmt.Sprintf("call-submit-%d", e.requests), "name": "submit_review", "arguments": string(args),
	}}, Usage: provider.Usage{Input: 10, Output: 2}}, r.Input, nil
}
func (e *env) Prepare(_ string, m review.MaterialSet, _ project.Role, _ string, _, diagnostic []any) ([]any, error) {
	return append([]any{map[string]any{"role": "user", "content": m.Authority + "\n" + m.Source}}, diagnostic...), nil
}
func (e *env) Unread([]any) ([]string, error) { return nil, nil }
func (e *env) Delivered([]any) error          { return nil }
func (e *env) Prefill(_ project.Role, _ string, _, input []any) ([]any, error) {
	return input, nil
}
func (e *env) Custody() error { return nil }
func (e *env) Verify(context.Context) (verify.Pass, error) {
	return verify.Pass{}, fmt.Errorf("the scripted review needs no verification")
}
func (e *env) Feedback(verify.Pass, string) string { return "" }
func (e *env) BaselineIntact() error               { return nil }
func (e *env) Comparison() []string                { return nil }
func (e *env) Save(review.Checkpoint) error        { return nil }
func (e *env) Boundary([]any, *review.Done) error  { return nil }
func (e *env) Reviewed(r core.ReviewRecord) error  { e.reviewed = append(e.reviewed, r); return nil }
func (e *env) Repaired() error                     { return nil }
func (e *env) Executor(*core.ExecutorState)        {}
func (e *env) Track() error                        { return nil }
func (e *env) Facts(string) error                  { return nil }
func (e *env) Progress(line string)                { e.progress = append(e.progress, line) }
func (e *env) Event(map[string]any)                {}
func (e *env) Err() error                          { return nil }
func (e *env) Write(name string, data any) error {
	b, err := json.Marshal(data)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(e.dir, name), b, 0o600)
}

func run(dir string, args ...string) string {
	cmd := exec.Command("git", append([]string{"-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false"}, args...)...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1")
	out, err := cmd.CombinedOutput()
	if err != nil {
		panic(fmt.Sprintf("git %v: %v\n%s", args, err, out))
	}
	return string(out)
}

func write(path, text string) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		panic(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		panic(err)
	}
}

func main() {
	var p plan
	if err := json.NewDecoder(os.Stdin).Decode(&p); err != nil {
		panic(err)
	}
	root, err := os.MkdirTemp("", "cannot-repair-")
	if err != nil {
		panic(err)
	}
	defer os.RemoveAll(root)
	run(root, "init", "-q", "-b", "main")
	write(filepath.Join(root, ".gitignore"), ".kogen/local/\n")
	write(filepath.Join(root, "app.txt"), "start\n")
	write(filepath.Join(root, project.FeaturePath("fixture")), "Feature: Fixture\n")
	run(root, "add", "-A")
	run(root, "commit", "-q", "-m", "start")
	start := strings.TrimSpace(run(root, "rev-parse", "HEAD"))
	write(filepath.Join(root, "app.txt"), "candidate\n")
	repo := git.New(root, nil)
	tree, err := repo.Tree(start, nil)
	if err != nil {
		panic(err)
	}
	dir := filepath.Join(root, ".kogen/local/runs/fixture-run")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		panic(err)
	}
	role := project.Role{Provider: "chatgpt", Model: "fixture-review-model", Effort: "medium"}
	in := review.Input{
		Candidate: review.Candidate{Root: root, Repo: repo, Start: start, Tree: tree},
		Intent:    review.Intent{Slug: "fixture", Text: "# Fixture intent\n", Role: role},
		Evidence:  review.Evidence{Pass: verify.Pass{N: 1, Clean: true, Green: true, Tree: tree}},
		Tools: review.Tools{
			Native: func(enabled []string) *tools.Tools { return &tools.Tools{Root: root, Enabled: enabled} },
			Record: func(tools.Call, tools.Output) map[string]any { return nil },
			Round: func(ctx context.Context, sess executor.Session, in executor.Input) (executor.RoundResult, error) {
				return sess.Round(ctx, in)
			},
			Home: os.Getenv("HOME"),
		},
		Number: 1,
		Run:    review.Run{ID: "fixture-run", Dir: dir},
	}
	e := &env{dir: dir, answers: p.Answers}
	res, rerr := review.Independent{}.Review(context.Background(), in, e)

	obs := map[string]any{"requests": e.requests, "unused_answers": len(e.answers), "feedbacks": e.feedbacks, "progress": e.progress, "stop": nil, "invalid": nil}
	if rerr != nil {
		if se, ok := sys.AsError(rerr); ok {
			obs["stop"] = se.Class + "/" + se.Reason
		} else {
			obs["stop"] = "unclassified: " + rerr.Error()
		}
	}
	if res.Invalid != nil {
		obs["invalid"] = map[string]any{"reason": res.Invalid.Reason, "rejected_verdict": res.Invalid.RejectedVerdict}
	}
	// The verdicts the review recorded: what it handed Env.Reviewed.
	recorded := []map[string]any{}
	for _, r := range e.reviewed {
		msgs := []string{}
		for _, f := range r.Findings {
			m, _ := f["message"].(string)
			msgs = append(msgs, m)
		}
		recorded = append(recorded, map[string]any{"verdict": r.Verdict, "messages": msgs})
	}
	obs["recorded"] = recorded
	obs["result_verdict"] = res.Record.Verdict
	if err := json.NewEncoder(os.Stdout).Encode(obs); err != nil {
		panic(err)
	}
}
