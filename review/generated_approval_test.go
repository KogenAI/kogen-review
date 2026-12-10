package review

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-coordinator/project"
)

// Approval is exact after trimming, from any of the caller's configured command kinds.
func TestRegenerationRequiresAnExactConfiguredCommand(t *testing.T) {
	for _, name := range []string{"none", "fixer", "check", "acceptance", "prefix", "substring"} {
		t.Run(name, func(t *testing.T) {
			marker := filepath.Join(t.TempDir(), "launched")
			command := "printf 'verified\\n' > data.txt; touch '" + marker + "'"
			var commands Commands
			want := generatedKept
			switch name {
			case "fixer":
				commands.Fix = []string{" \t" + command + "\n"}
				want = generatedSummarised
			case "check":
				commands.Checks = []project.Check{{Name: "regenerate", Run: "\n" + command + " "}}
				want = generatedSummarised
			case "acceptance":
				commands.Acceptance = " " + command + "\t"
				want = generatedSummarised
			case "prefix":
				commands.Fix = []string{command + " extra"}
			case "substring":
				commands.Acceptance = "echo before; " + command + "; echo after"
			}
			r := newEdgeRepo(t)
			r.write("data.txt", "verified\n")
			tree := r.commit("candidate", nil)
			files := []*generatedCandidate{{GeneratedFile: GeneratedFile{Path: "data.txt", Command: " \t" + command + "\n"}, content: "verified\n"}}
			in := Input{Candidate: Candidate{Repo: git.New(r.root, nil)}, Evidence: Evidence{Commands: commands}}
			if err := regenerate(context.Background(), in, tree, files); err != nil {
				t.Fatal(err)
			}
			_, err := os.Stat(marker)
			if launched := err == nil; launched != (want == generatedSummarised) {
				t.Errorf("command launched: %v, want outcome %s", launched, want)
			}
			if files[0].Outcome != want || len(generatedFindings(files)) != 0 {
				t.Errorf("regeneration outcome %+v, want %s without findings", files[0], want)
			}
		})
	}
}
