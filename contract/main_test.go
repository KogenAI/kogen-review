package contract

import (
	"os"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/durable"
)

// quintNode and quintTool keep the caller's Node binary and Quint tool (KOGEN_NODE and
// KOGEN_QUINT) for the Quint replay driver, captured before TestMain strips every KOGEN_*.
var quintNode, quintTool string

// TestMain isolates the process from the caller: no inherited GIT_* or KOGEN_* variable, no
// global or system Git configuration, and a HOME of its own. The reviewers read the Build's
// environment only through the fake host, and the run record's writes skip durable syncing as
// in kogen-build's own test main.
func TestMain(m *testing.M) {
	quintNode, quintTool = os.Getenv("KOGEN_NODE"), os.Getenv("KOGEN_QUINT")
	for _, kv := range os.Environ() {
		k, _, _ := strings.Cut(kv, "=")
		if strings.HasPrefix(k, "GIT_") || strings.HasPrefix(k, "KOGEN_") || k == "EMAIL" {
			os.Unsetenv(k)
		}
	}
	home, err := os.MkdirTemp("", "kogen-review-contract-home-")
	if err != nil {
		panic(err)
	}
	os.Setenv("HOME", home)
	os.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	os.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	os.Setenv("GIT_TERMINAL_PROMPT", "0")
	durable.SkipSyncInTests()
	code := m.Run()
	os.RemoveAll(home)
	os.Exit(code)
}
