// Command driver runs one scripted external review of a saved Git candidate whose app.txt holds
// file_lines lines (the last ended by a newline when final_newline is true) and writes what it
// observed as one JSON object on stdout. Standard input is the plan: {"rounds": [structured
// verdict objects, one per executor round], "max_rounds": n, "file_lines": n, "final_newline": bool}.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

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
	Rounds       []json.RawMessage `json:"rounds"`
	MaxRounds    int               `json:"max_rounds"`
	FileLines    int               `json:"file_lines"`
	FinalNewline bool              `json:"final_newline"`
}

// env is the review's Env: no model, no verification (the candidate's pass is green), the run
// log kept in memory.
type env struct {
	dir      string
	events   []map[string]any
	progress []string
}

func (e *env) Request(context.Context, review.Request) (*provider.Response, []any, error) {
	return nil, nil, fmt.Errorf("an external review makes no model request")
}
func (e *env) Prepare(string, review.MaterialSet, project.Role, string, []any, []any) ([]any, error) {
	return nil, fmt.Errorf("an external review prepares no conversation")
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
func (e *env) Reviewed(core.ReviewRecord) error    { return nil }
func (e *env) Repaired() error                     { return nil }
func (e *env) Executor(*core.ExecutorState)        {}
func (e *env) Track() error                        { return nil }
func (e *env) Facts(string) error                  { return nil }
func (e *env) Progress(line string)                { e.progress = append(e.progress, line) }
func (e *env) Event(ev map[string]any)             { e.events = append(e.events, ev) }
func (e *env) Err() error                          { return nil }
func (e *env) Write(name string, data any) error {
	b, err := json.Marshal(data)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(e.dir, name), b, 0o600)
}

func descriptor() executor.Descriptor {
	return executor.Descriptor{Name: "fixture-executor", Contract: "1", Version: "1.0.0",
		RoleCapabilities: map[string]executor.RoleCapabilities{executor.RoleReview: {}}}
}

// fake is the external executor: each round returns the next scripted structured verdict.
type fake struct {
	results []json.RawMessage
	inputs  []executor.Input
}

func (x *fake) Describe() executor.Descriptor { return descriptor() }
func (x *fake) Start(context.Context, executor.Task, executor.Sink) (executor.Session, error) {
	return &session{x: x}, nil
}

type session struct{ x *fake }

func (s *session) Handle() executor.Handle {
	return executor.Handle{Role: executor.RoleReview, Executor: "fixture-executor", Version: "1.0.0", SessionID: "review-session-1"}
}
func (s *session) Close() error { return nil }
func (s *session) Round(_ context.Context, in executor.Input) (executor.RoundResult, error) {
	s.x.inputs = append(s.x.inputs, in)
	if len(s.x.results) == 0 {
		return executor.RoundResult{}, fmt.Errorf("the scripted executor has no round %d", len(s.x.inputs))
	}
	r := s.x.results[0]
	s.x.results = s.x.results[1:]
	return executor.RoundResult{Ending: executor.EndFinish, Structured: r, Handle: s.Handle()}, nil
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
	root, err := os.MkdirTemp("", "line-inside-file-")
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
	start := run(root, "rev-parse", "HEAD")
	start = start[:len(start)-1]
	text := ""
	for i := 1; i <= p.FileLines; i++ {
		text += fmt.Sprintf("candidate line %d", i)
		if i < p.FileLines || p.FinalNewline {
			text += "\n"
		}
	}
	write(filepath.Join(root, "app.txt"), text)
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
	e := &env{dir: dir}
	x := &fake{results: p.Rounds}
	res, rerr := review.NewExternal(x, descriptor(), p.MaxRounds).Review(context.Background(), in, e)

	obs := map[string]any{"executor_rounds": len(x.inputs), "unread_rounds": len(x.results), "verdict": res.Record.Verdict, "findings": len(res.Record.Findings), "stop": nil, "invalid": nil, "requests": nil, "recorded_verdict": nil}
	var feedbacks []string
	for _, i := range x.inputs {
		feedbacks = append(feedbacks, i.Feedback)
	}
	obs["feedbacks"] = feedbacks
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
	if res.Account != nil {
		obs["requests"] = res.Account.Review.Requests
	}
	var allowances []map[string]any
	for _, ev := range e.events {
		if ev["event"] == "review_allowance" {
			allowances = append(allowances, map[string]any{"why": ev["why"], "rejected_verdicts": ev["rejected_verdicts"]})
		}
	}
	obs["allowances"] = allowances
	obs["progress"] = e.progress
	messages := []string{}
	for _, f := range res.Record.Findings {
		m, _ := f["message"].(string)
		messages = append(messages, m)
	}
	obs["messages"] = messages
	lines := []any{}
	for _, f := range res.Record.Findings {
		lines = append(lines, f["line"])
	}
	obs["finding_lines"] = lines
	if data, err := os.ReadFile(filepath.Join(dir, review.File(1))); err == nil {
		var rec map[string]any
		if json.Unmarshal(data, &rec) == nil {
			obs["recorded_verdict"] = rec["verdict"]
		}
	}
	if err := json.NewEncoder(os.Stdout).Encode(obs); err != nil {
		panic(err)
	}
}
