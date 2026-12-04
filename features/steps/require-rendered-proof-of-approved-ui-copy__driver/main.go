// Command lockedcopyfixture drives native Review with a scripted submit_review call.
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
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-loop/tools"
	"github.com/KogenAI/kogen-review/review"
	"github.com/KogenAI/kogen-verification/verify"
)

type submission struct {
	Label        string          `json:"label"`
	Requirements json.RawMessage `json:"requirements"`
}

type fixture struct {
	Intent      string       `json:"intent"`
	Scenario    string       `json:"scenario"`
	Submissions []submission `json:"submissions"`
}

type observation struct {
	Label        string          `json:"label"`
	Verdict      string          `json:"verdict"`
	ApprovedTree string          `json:"approved_tree"`
	Stop         string          `json:"stop"`
	Problems     []string        `json:"problems"`
	Requirements json.RawMessage `json:"requirements"`
}

type scripted struct {
	review.Env
	args     string
	requests int
	written  json.RawMessage
}

func (s *scripted) Prepare(_ string, m review.MaterialSet, _ project.Role, _ string, _, _ []any) ([]any, error) {
	return []any{map[string]any{"role": "user", "content": m.Authority + "\n" + m.Source}}, nil
}

func (s *scripted) Request(_ context.Context, r review.Request) (*provider.Response, []any, error) {
	s.requests++
	if s.requests > 8 {
		return nil, nil, fmt.Errorf("fixture exhausted eight scripted submissions")
	}
	return &provider.Response{Items: []map[string]any{{
		"type": "function_call", "name": "submit_review", "call_id": fmt.Sprintf("call-%d", s.requests), "arguments": s.args,
	}}, Usage: provider.Usage{Input: 10, Output: 2}}, r.Input, nil
}

func (*scripted) Save(review.Checkpoint) error       { return nil }
func (*scripted) Facts(string) error                 { return nil }
func (*scripted) Boundary([]any, *review.Done) error { return nil }
func (*scripted) Unread([]any) ([]string, error)     { return nil, nil }
func (*scripted) Delivered([]any) error              { return nil }
func (*scripted) Custody() error                     { return nil }
func (*scripted) BaselineIntact() error              { return nil }
func (*scripted) Reviewed(core.ReviewRecord) error   { return nil }
func (*scripted) Progress(string)                    {}
func (*scripted) Event(map[string]any)               {}
func (*scripted) Err() error                         { return nil }
func (*scripted) Track() error                       { return nil }
func (*scripted) Verify(context.Context) (verify.Pass, error) {
	return verify.Pass{}, fmt.Errorf("unexpected verification: this fixture submits no edits")
}

func (s *scripted) Write(name string, value any) error {
	if name != review.File(1) {
		return nil
	}
	b, err := json.Marshal(value)
	if err != nil {
		return err
	}
	var record struct {
		Requirements json.RawMessage `json:"requirements"`
	}
	if err := json.Unmarshal(b, &record); err != nil {
		return err
	}
	s.written = record.Requirements
	return nil
}

func gitCommand(root string, args ...string) (string, error) {
	argv := append([]string{"-c", "user.name=Review Fixture", "-c", "user.email=review@example.test", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"}, args...)
	cmd := exec.Command("git", argv...)
	cmd.Dir = root
	b, err := cmd.CombinedOutput()
	if err != nil {
		return "", fmt.Errorf("git %v: %w: %s", args, err, b)
	}
	return strings.TrimSpace(string(b)), nil
}

func drive(f fixture, root string) error {
	const slug = "fixture"
	intentDir := filepath.Join(root, project.IntentDir(slug))
	if err := os.MkdirAll(intentDir, 0o755); err != nil {
		return err
	}
	feature := "Feature: Fixture\n  Scenario: " + f.Scenario + "\n    Then the fixture renders\n"
	for path, text := range map[string]string{
		filepath.Join(root, project.FeaturePath(slug)): feature,
		filepath.Join(intentDir, "intent.md"):          f.Intent,
		filepath.Join(root, "app.txt"):                 "start\n",
	} {
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			return err
		}
	}
	for _, args := range [][]string{{"init", "-q"}, {"add", "-A"}, {"commit", "-qm", "start"}} {
		if _, err := gitCommand(root, args...); err != nil {
			return err
		}
	}
	start, err := gitCommand(root, "rev-parse", "HEAD")
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(root, "app.txt"), []byte("candidate\n"), 0o600); err != nil {
		return err
	}
	repo := git.New(root, nil)
	tree, err := repo.Tree(start, nil)
	if err != nil {
		return err
	}
	in := review.Input{
		Candidate: review.Candidate{Root: root, Repo: repo, Start: start, Tree: tree},
		Intent: review.Intent{Slug: slug, Text: f.Intent, Approval: []byte(f.Intent), Role: project.Role{
			Provider: "chatgpt", Model: "fixture-review-model", Effort: "medium",
		}},
		Evidence: review.Evidence{Pass: verify.Pass{N: 1, Clean: true, Green: true, Tree: tree,
			Acceptance: &verify.Acceptance{Scenarios: []verify.ScenarioResult{{Name: f.Scenario, Status: "passed"}}},
		}},
		Tools: review.Tools{Native: func(enabled []string) *tools.Tools {
			return &tools.Tools{Root: root, Enabled: enabled}
		}},
		Number: 1,
	}
	out := make([]observation, 0, len(f.Submissions))
	for _, sub := range f.Submissions {
		args := map[string]any{"verdict": "approve", "findings": []any{}}
		if sub.Requirements != nil {
			args["requirements"] = sub.Requirements
		}
		b, err := json.Marshal(args)
		if err != nil {
			return err
		}
		env := &scripted{args: string(b)}
		res, err := (review.Independent{}).Review(context.Background(), in, env)
		o := observation{Label: sub.Label, Verdict: res.Record.Verdict, Problems: []string{}, Requirements: env.written}
		if res.Record.Verdict == "approve" {
			o.ApprovedTree = res.Record.Tree
		}
		if e, ok := sys.AsError(err); ok {
			o.Stop = e.Class + "/" + e.Reason
		} else if err != nil {
			o.Stop = err.Error()
		}
		if res.Invalid != nil {
			o.Problems = res.Invalid.Problems
		}
		out = append(out, o)
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"tree": tree, "observations": out})
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	var f fixture
	if err := json.NewDecoder(os.Stdin).Decode(&f); err != nil {
		return err
	}
	root, err := os.MkdirTemp("", "locked-copy-candidate-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(root)
	return drive(f, root)
}
