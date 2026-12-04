# Test the external review round limit

Slug: review-rejected-verdict-unicode-limit
Model: not applicable — this adds one regression test and changes no state transitions.
Acceptance:
- .kogen/intents/review-rejected-verdict-unicode-limit/acceptance.feature
- features/steps/review-rejected-verdict-unicode-limit__steps.js

Close the coverage gap in ev-959b3006 with one model-free regression in `contract/external_test.go`, reusing the existing fake executor. That is the only file Build changes. Do not change the configured limit, production code, existing tests or executor round semantics. Nothing is replaced or removed.

## Decisions
- With maxRounds 1 and a first round that ends without a valid verdict, the review returns the round-limit error after exactly one round. The fake executor receives no second round input and the account records one review request (source: request)
- Call `review.NewExternal(x, externalDescriptor(), maxRounds).Review(context.Background(), in, h)` using the existing fixture and fake executor. Exercise the invalid-verdict correction path, so the review would try again if another round were permitted. Detect an extra invocation by observing the fake's recorded inputs, not by exhausting its replies (evidence: contract/external_test.go; contract/helper_test.go; review/external.go) (source: request)
- Check the returned stop against `executor.RoundLimit(maxRounds)` (`*sys.Error`, class `candidate`, reason `executor_round_limit`, with its limit-specific detail and exit), the exact number of recorded inputs, and a non-nil `Result.Account` with the exact `Review.Requests` count. These observations distinguish a wrong stop, an extra invocation and counting a round that never started (evidence: review/external.go; review/account.go; contract/helper_test.go; consumes/kogen-executor/executor_test.go) (source: request)
- Keep the existing successful-round and cap-forwarding checks. The exhaustion test adds coverage of the retry boundary after a rejected verdict, not a second repair-limit test (evidence: contract/external_test.go; contract/repair_progress_test.go) (source: request)
- Acceptance fixture safeguards only, chosen by Shape: `-timeout=40s` for the Go test binary, a subprocess watchdog of 95000 ms and an output buffer of `8 * 1024 * 1024` bytes. These keep a broken proof bounded; neither the regression nor the scenarios assert these as limits on the review behavior (assumption: The request does not address these fixture settings, and no observed evidence or recorded assumption supports the three chosen values.) (source: request)

## Source comparison
- Addressed: ev-959b3006 and Acceptance 1–2 are the sole change, covered by the correspondingly titled scenarios in `acceptance.feature` and the single added regression specified in Decisions and Tests. The scenarios fix `maxRounds` at 1 and distinguish a different error, an extra input and accounting for an unstarted request.
- Addressed: the request's `contract/external_test.go`-only Build scope and fake-executor reuse are retained above; no configured limit or round semantics change. The existing success and repair tests remain intact. Intent and acceptance artifacts are separate from implementation scope.
- Superseded as a description only: the queue note records the Factory manager's 4 Dec 2026 decision to build the request as written. `review-rejected-verdict-unicode-limit` remains the exact artifact and binding slug; Unicode or verdict-message size changes are not part of this request. No requested behavior is omitted or conflicts with the contract.

## Tests
- Return the round-limit stop after the only permitted round: add one model-free regression in `contract/external_test.go`; the first scenario challenges the error assertion (regression)
- Do not send a second input or charge an unstarted request: assert both independent counts in the same Go regression; the second scenario challenges each count separately (regression)
- Successful round and cap forwarded to the executor: keep `TestExternalReviewApprovesInItsOwnSession` unchanged (existing)

## Feasibility
- Go 1.27.2 and Git were present; the anchored existing approval test and the unchanged `./contract` package both produced real `go test -json` run/pass events and exited 0. Trying to compile only `contract/external_test.go` and `contract/helper_test.go` failed because other package fixtures supply helpers; run the package instead. The scenarios use the configured Node/Cucumber bridge, the local Go toolchain and pinned modules (`go.mod`), and the existing Git candidate fixture. No model or service credentials are used.
- The acceptance observer records actual Go test outcomes, unmodified and under isolated temporary Go overlays. Its evidence is a test that passes unmodified and fails on each independent fault. These overlays are proof inputs only and never edit the checkout. The scenarios do not name a test that Build must invent.
- evidence: {"id":"round-limit-mutation-observer","kind":"observer","inputs":["review/external.go","contract/external_test.go","contract/helper_test.go","go.mod"],"observers":["features/steps/review-rejected-verdict-unicode-limit__steps.js"],"checks":[{"name":"good","command":"node features/steps/review-rejected-verdict-unicode-limit__steps.js good","exit":0,"output":"observer detected failure in the test that ran and passed unmodified\n"},{"name":"bad","command":"node features/steps/review-rejected-verdict-unicode-limit__steps.js bad","exit":1,"output":"observer rejected a surviving mutation\n"}]}
