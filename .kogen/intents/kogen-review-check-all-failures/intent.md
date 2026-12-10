# Report every failing check in one make check run

Slug: kogen-review-check-all-failures
Model: not applicable — the change is a command runner script with no state that persists or transitions between runs
Acceptance:
- .kogen/intents/kogen-review-check-all-failures/acceptance.feature
- features/steps/kogen-review-check-all-failures__steps.js

`make check` currently runs its four commands in one recipe, so it stops at the first failing command and hides every later failure. After this change `make check` runs every command it runs today, in the same order, and keeps going after a command fails. After the last command it prints one summary block: the line `check summary:` and then one line per command, `PASS <command>` or `FAIL <command>`, in the order the commands ran. The full output of each failed command appears above the summary, under a line `== FAIL <command>`. `make check` exits non-zero when any command failed and zero when all passed. The runner is a script in this repository under `scripts/`, called from the Makefile, with no new dependency. The summary block is the last output of the runner, so nothing is printed after its last line.

Runner interface (how acceptance drives it on its own command list): the runner is the first path under `scripts/` that the Makefile's `check` recipe names, and `sh <runner> <command-list-file>` reads the file named by its only argument, one shell command per line (blank lines ignored), and runs each line with `sh -c`, in file order, from the current directory, with its standard input closed. A failing command does not stop the run. For each failed command it prints a line `== FAIL <command>` followed by that command's full combined standard output and standard error, then the summary block. All of it goes to standard output. It exits non-zero when any command failed and zero otherwise. `<command>` is the line exactly as written in the list file.

Required edits:
- A runner script under `scripts/` implementing that interface (the proposed implementation names it `scripts/check.sh`).
- A command list file under `scripts/` holding exactly the four commands of today's recipe in today's order, one per line: `test -z "$(gofmt -l .)"`, `go build ./...`, `go vet ./...`, `GOFLAGS=-trimpath go test ./...` (the proposed implementation names it `scripts/check.commands`).
- `Makefile`: the `check` recipe becomes one line that calls the runner with that list file, runner path first; `.PHONY: check` stays.

The four commands equal the configured checks `format`, `compile`, `vet` and `go-test` of `.kogen/project.yaml`, which stay unchanged.

## Decisions
- `make check` runs every command it runs today, in the same order, and keeps going after a command fails (evidence: Makefile; .kogen/project.yaml) (source: request)
- After the last command the runner prints one summary block that starts with the line `check summary:` and then one line per command, `PASS <command>` or `FAIL <command>`; the full output of each failed command appears above the summary, under a line `== FAIL <command>` (evidence: Makefile) (source: request)
- `make check` exits non-zero when any command failed and zero when all passed (evidence: Makefile) (source: request)
- The runner is a script under `scripts/` called from the Makefile, with no new dependency (evidence: Makefile; README.md) (source: request)
- The runner takes its command list from a file given as its only argument, one command per line, and the Makefile passes a list file under `scripts/`; acceptance finds the runner by the first `scripts/` path in the Makefile's check recipe and does not assert its file name (constraint: acceptance calls `sh <runner> <file>`) (assumption: the list-file interface is chosen by the Shaper, the request only says a script under `scripts/`) (source: request)
- Output of a command that passed is not specified; only failed output is required above the summary (assumption: the owner does not require passing output to be shown or hidden) (source: request)
- Acceptance exercises the real `make check` once (all four commands pass, summary lists each as PASS) and the runner on temporary command lists for the failure scenarios, so the repository's own tests never need to fail (evidence: .kogen/project.yaml) (source: request)
- make check runs every command it runs today in the same order and keeps going after a command fails (decision: D1, round 1) (constraint: commands: test -z "$(gofmt -l .)", go build ./..., go vet ./..., GOFLAGS=-trimpath go test ./...) (evidence: Makefile; .kogen/project.yaml) (source: request)
- Runner prints `check summary:` then one PASS/FAIL line per command, with failed output under `== FAIL <command>` above the summary (decision: D2, round 1) (evidence: Makefile) (source: request)
- make check exits non-zero when any command failed, zero when all passed (decision: D3, round 1) (evidence: Makefile) (source: request)
- Runner is POSIX sh scripts/check.sh, no new dependency (decision: D4, round 1) (evidence: Makefile; README.md) (source: request)
- Runner takes a command-list file as its only argument; Makefile passes scripts/check.commands (decision: D5, round 1) (assumption: The names scripts/check.sh and scripts/check.commands are chosen by the Shaper; the request only says a script under scripts/.) (source: request)
- Output of passing commands is unspecified (decision: D6, round 1) (assumption: Owner does not require passing output shown or hidden.) (source: request)
- Acceptance runs the real make check once and the runner on temporary lists for failure scenarios (decision: D7, round 1) (evidence: .kogen/project.yaml) (assumption: Real make check duration was observed once at about 29 s warm-cache in this checkout; a cold cache could be slower against the 120 s step limit.) (source: request)
- The runner is a script under scripts/ called from the Makefile, with no new dependency (decision: D8, round 1) (evidence: Makefile; README.md) (source: request)
- Runner takes a command-list file as its only argument; acceptance finds the runner as the first scripts/ path in the Makefile check recipe (decision: D9, round 1) (assumption: The list-file interface is chosen by the Shaper; the request only says a script under scripts/.) (source: request)

## Source comparison
- Build 1 "runs every command it runs today, in the same order, and keeps going after a command fails": addressed by the list file plus the runner; scenarios "All pass" (real `make check`, exact four PASS lines in order) and "Later commands still run" (the later commands really run, shown by a file one of them creates).
- Build 2 summary and `== FAIL <command>` output above the summary: addressed; scenario "Two failures shown together" checks the exact summary block and each failed command's output under its header, for output on standard error and on standard output.
- Build 3 exit status: addressed; "All pass" requires exit zero, the two failure scenarios require non-zero.
- Build 4 runner in this repository under `scripts/`, no new dependency: addressed by the runner script; the list-file interface is recorded in Decisions D4 and D5.
- Acceptance 1, 2, 3 and the Check notes: addressed one for one by the three scenarios "All pass", "Two failures shown together" and "Later commands still run"; failure scenarios use the runner on a temporary list in a temporary directory.
- Check note "checks in `.kogen/project.yaml` pass unchanged": addressed; the file is not edited and the configured `format`, `compile`, `vet` and `go-test` checks still apply to the new files.

## Tests
- `make check` on the real repository exits zero and summarizes the four commands as PASS in order: scenario "All pass" (scenario)
- One run with two failing commands exits non-zero, shows each failed command's output under `== FAIL <command>` above the summary and lists both as FAIL: scenario "Two failures shown together" (scenario)
- A failing first command does not stop the run: later commands run and every one has a PASS or FAIL line: scenario "Later commands still run" (scenario)
- The Go suite and the other configured checks are unchanged: `format`, `compile`, `vet`, `go-test` (existing)

## Feasibility
- none
