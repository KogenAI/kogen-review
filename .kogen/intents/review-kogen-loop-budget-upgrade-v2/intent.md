# Pin kogen-loop and use its provider input budget

Slug: review-kogen-loop-budget-upgrade-v2
Model: not applicable — the change repins a dependency and renames one constant reference; it has no state of its own
Acceptance:
- .kogen/intents/review-kogen-loop-budget-upgrade-v2/acceptance.feature
- features/steps/review-kogen-loop-budget-upgrade-v2__steps.js

kogen-review does not compile against kogen-loop `v0.0.0-20261210205114-01a8a3aa01e8` because `review/parts.go` and the `consumes/kogen-loop/` suite reference the removed `tools.InputBudgetBytes`. After this change `go.mod` and `go.sum` pin `github.com/KogenAI/kogen-loop` to `v0.0.0-20261210205114-01a8a3aa01e8`; `review/parts.go` imports `github.com/KogenAI/kogen-loop/provider` (and no longer `.../tools`) and sets `const reviewCeiling = provider.DefaultInputBudgetBytes`; no Go file outside `.kogen/` and `features/` references `tools.InputBudgetBytes`; `consumes/kogen-loop/api_test.go`, `tools_test.go`, `provider_test.go` and `README.md` reference `provider.DefaultInputBudgetBytes` instead. Existing files under `.kogen/intents/` and `features/steps/` are left untouched. `test -z "$(gofmt -l .)"`, `go build ./...`, `go vet ./...` and `GOFLAGS=-trimpath go test ./...` pass. Nothing else is added: no comments, fallbacks or options.

The new constant is 1638400, not 524288, and `provider.Client.Respond` now refuses a request only when it exceeds the selected model profile's documented context. The tests that assumed 524288 are therefore updated to the new values, because the request requires `go test ./...` to pass: `consumes/kogen-loop/tools_test.go` expects 1638400; `consumes/kogen-loop/provider_test.go`'s over-budget test uses the profiled role `gpt-6.1-sol` (context 1050000), a 1100000-byte value and the detail `exceeds model context 1050000`; `consumes/kogen-loop/README.md` describes that refusal the same way; and `contract/reset_test.go`'s two fixed sizes (525000 and 600000) become `provider.DefaultInputBudgetBytes+1000` so they still exceed the ceiling the native reviewer's reset tests measure against.

## Decisions
- Go modules are repinned with the go command so `go.sum` holds exactly the module and go.mod hashes of the new kogen-loop version; the stale `kogen-coordinator v0.0.0-20261111112437-c6aafd03296b` lines that `go mod tidy` drops are removed with it (decision: D1, round 1) (evidence: go.mod) (assumption: removing the two unused kogen-coordinator go.sum lines that tidy drops is acceptable; the request names only go.mod and go.sum) (source: request)
- `reviewCeiling` becomes `provider.DefaultInputBudgetBytes` (1638400) with the `provider` import replacing the `tools` import in `review/parts.go`; the preceding prose comments that name the constant are updated to the new name and no comment is added (decision: D2, round 1) (evidence: review/parts.go) (source: request)
- The retired `tools.InputBudgetBytes` is removed everywhere in Go files outside `.kogen/` and `features/`, with no alias; `features/steps/k-consumes-review__fixtures.js` and the existing intents keep their historical mentions because the request leaves `.kogen/intents/` and `features/steps/` untouched (decision: D3, round 1) (evidence: consumes/kogen-loop/api_test.go; consumes/kogen-loop/tools_test.go; consumes/kogen-loop/README.md) (source: request)
- The consumes test that sends an over-budget request uses the profiled role `gpt-6.1-sol` and a request larger than its 1050000-byte context, because `gpt-5` has no profile in the new kogen-loop and is never refused for size (decision: D4, round 1) (evidence: consumes/kogen-loop/provider_test.go) (assumption: the new refusal text `exceeds model context 1050000` was observed in a scratch copy outside the checkout where `go test ./consumes/kogen-loop/` passed; Kogen did not record it) (source: request)
- `contract/reset_test.go` sizes are derived from `provider.DefaultInputBudgetBytes` so the native reset tests keep exceeding the ceiling; no other contract test changes (decision: D5, round 1) (evidence: contract/reset_test.go) (assumption: in a scratch copy outside the checkout `go test ./review/ ./contract/ ./cmd/...` passed with this change; Kogen did not record it) (source: request)
- Acceptance asserts the request's four outcomes and runs the compile, vet, format checks and only `go test ./consumes/kogen-loop/`, because the whole `go test ./...` takes several minutes and exceeds the 120 s step limit; the full `GOFLAGS=-trimpath go test ./...` stays the configured `go-test` check that Kogen runs separately (decision: D6, round 1) (evidence: contract/reset_test.go; review/parts.go) (assumption: the narrowed go test step is accepted as acceptance for outcome 4) (source: request)
- No hard limits, new settings or fallbacks are added; the change reuses the one constant the producer exports (decision: D7, round 1) (constraint: no comments, no fallbacks, no options) (source: request)

## Source comparison
- Outcome 1 (go.mod and go.sum pin the version): scenario "kogen-loop is pinned" checks the single kogen-loop require line and its two go.sum hash lines.
- Outcome 2 (review/parts.go imports provider and sets the constant; no other Go file references the removed constant): scenario "The review ceiling comes from the provider package".
- Outcome 3 (four consumes/kogen-loop files reference `provider.DefaultInputBudgetBytes`; existing intents and step files untouched): scenario "The kogen-loop consumes suite names the provider constant".
- Outcome 4 (format, build, vet, test pass): scenario "The repository builds and its checks pass" runs the format, compile and vet checks and the consumes kogen-loop tests; the full `go test ./...` is the existing configured `go-test` check.
- The request retires `tools.InputBudgetBytes` (used by `review/parts.go`, `consumes/kogen-loop/api_test.go`, `tools_test.go`, `provider_test.go` and `README.md`); the old route is removed with no alias.

## Tests
- go.mod and go.sum pin kogen-loop to the new version: scenario "kogen-loop is pinned" (scenario)
- review/parts.go uses provider.DefaultInputBudgetBytes and no Go file outside .kogen and features names tools.InputBudgetBytes: scenario "The review ceiling comes from the provider package" (scenario)
- The consumes kogen-loop files reference provider.DefaultInputBudgetBytes and protected paths are untouched: scenario "The kogen-loop consumes suite names the provider constant" (scenario)
- The repository compiles, vets, is gofmt clean and the kogen-loop consumes tests pass: scenario "The repository builds and its checks pass" (scenario)
- The consumes budget tests and the reset contract tests expect the new ceiling: update `TestInputBudgetBytesIsTheRequestCeiling`, `TestRequestInputInstructionsAndToolsCountAgainstTheBudget` in `consumes/kogen-loop/` and the sizes in `contract/reset_test.go` (existing)
- none: the change processes no collection of records, so no work grows with a record count

## Feasibility
- none
