package main

import (
	"encoding/json"
	"os"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-review/review"
)

type env struct{ review.Env }

func (env) Unread([]any) ([]string, error) { return nil, nil }

func main() {
	var args map[string]any
	d := json.NewDecoder(os.Stdin)
	d.UseNumber()
	if err := d.Decode(&args); err != nil {
		panic(err)
	}
	root := os.Args[1]
	v, p, err := review.Validate(review.Input{Candidate: review.Candidate{Root: root, Repo: git.New(root, nil), Start: os.Args[2]}}, env{}, args, nil)
	if err != nil {
		panic(err)
	}
	if err := json.NewEncoder(os.Stdout).Encode(map[string]any{"verdict": v, "problems": p}); err != nil {
		panic(err)
	}
}
