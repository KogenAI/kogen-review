# Add a make check entry point

Slug: review-make-check-entry
Model: not applicable — adding a Makefile target and a README sentence; there is no state or interacting rule to model
Acceptance:
- .kogen/intents/review-make-check-entry/acceptance.feature
- features/steps/review-make-check-entry__steps.js

This repository has no single command that runs its checks: `.kogen/project.yaml` lists them as separate entries. Add a `Makefile` at the repository root with a `check` target, declared `.PHONY`, that runs exactly the four commands `test -z "$(gofmt -l .)"`, `go build ./...`, `go vet ./...` and `GOFLAGS=-trimpath go test ./...` in that order, and stops at the first failure: make runs no later command and itself exits non-zero (make's own status, not the failing command's code). In the Makefile the first command must be written so that make passes `$(gofmt -l .)` to the shell instead of expanding it itself (`$$(gofmt -l .)`). README.md gets a sentence that tells the reader `make check` is the one command to run before a change is finished. `.kogen/project.yaml` stays as it is: no checks added, no commands changed, no tests touched. Nothing is replaced or removed.

## Decisions
- The `check` target is declared `.PHONY` and its recipe is exactly the four commands in the requested order, one per recipe line, with no `-` or `@` prefix, no `;` or `||` joining and no other command, so make stops at the first failing line and exits with its own non-zero status (decision: D1, round 1) (constraint: the exact non-zero value is not checked) (source: request)
- The README sentence goes in the existing `## Testing` section, names `make check` in backticks and says it is the command to run before a change is finished; the existing command block there is left as it is (decision: D2, round 1) (evidence: README.md) (source: request)
- `.kogen/project.yaml` is not edited; acceptance compares its bytes to the SHA-256 of the base commit's file, since the repository's configured checks stay the source of truth for Kogen (decision: D3, round 1) (evidence: .kogen/project.yaml) (source: request)
- Acceptance runs make against a scratch copy of the Makefile with logging shim `go` and `gofmt` programs first on PATH, so it observes which commands ran without running the real checks, and it checks only that make's exit status is non-zero (decision: D4, round 1) (assumption: GNU make is available where acceptance runs) (source: request)

## Source comparison
- Makefile with a `.PHONY` `check` target running the four listed commands in order: addressed by acceptance scenario "`make check` runs the listed checks in order" (`make -n check` output, the same with a file named `check` present, and a run with logging shims).
- Stops at the first failure with make's own non-zero exit: addressed by scenario "It stops at the first failure" (first command failing, and a middle command failing).
- README tells the reader to run `make check` before finishing a change: addressed by scenario "The README names it".
- `.kogen/project.yaml` unchanged: addressed by scenario "Nothing else changes"; no other behavior is added, omitted or superseded.

## Tests
- `make check` prints and runs the four commands in order: scenario "`make check` runs the listed checks in order" (scenario)
- `make check` stops at the first failure with a non-zero make status: scenario "It stops at the first failure" (scenario)
- README names `make check` as the command to run before a change is finished: scenario "The README names it" (scenario)
- `.kogen/project.yaml` is unchanged: scenario "Nothing else changes" (scenario)

## Feasibility
- none
