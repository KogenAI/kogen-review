# Require actual generated output

Slug: require-actual-generated-output
Model: not applicable — this is a deterministic check of scratch-file output, with no new persistent state or interacting state transitions
Acceptance:
- .kogen/intents/require-actual-generated-output/acceptance.feature
- features/steps/require-actual-generated-output__steps.js
- features/steps/require-actual-generated-output__driver/probe_test.go.txt

In `regenerate` in `review/generated.go`, require evidence that the regenerating command produced the candidate file before summarising it. The reviewed tree already supplies that file in the extracted scratch directory; those inherited bytes must no longer qualify as generator output. Only after establishing actual output should regeneration compare its bytes with the candidate.

A successful command producing no file leaves the full generated-file contents in review material, not a digest. Actual output identical to the candidate replaces those contents with the digest. Different output leaves full contents and flags the mismatch against the regenerated digest. Keep this change confined to regeneration and its regression coverage; introduce no configuration, alternate generation route or unrelated review-policy changes.

## Decisions
- Require evidence that the command itself produced the file before treating it as summarised. Only then compare the bytes. A successful command writing no output keeps full contents; identical written output gets digest treatment; different written output keeps full contents and flags the regenerated-digest mismatch. (decision: D1, round 1) (evidence: review/generated.go) (source: request)
- Remove the candidate targets associated with the current approved command from its extracted scratch copy before executing it, then use the existing byte comparison and outcome handling. Preserve command approval, scratch isolation and the existing mismatch/blocking policy. (decision: D2, round 1) (evidence: review/generated.go; review/external.go; review/parts_catalog_test.go; review/generated_approval_test.go) (source: request)

## Source comparison
- Addressed: Request Background and Build 1 identify inherited scratch-copy bytes as false evidence. The outcome prose, D1–D2 and the no-output scenario require actual generation in `regenerate` in `review/generated.go`, replacing inherited-file equality as sufficient evidence. Pre-run removal is the Request's suggested mechanism, not a new setting.
- Addressed: Request Acceptance 1–3 map respectively to the three exactly named scenarios in acceptance.feature. They execute real Git extraction, approved shell generation, generated-file evidence and summarisation; assertions distinguish full contents from digest-only treatment and verify the actual regenerated digest for different output. The matching case also runs `External.Review`, checking persisted source, evidence and delivered parts.
- Addressed: the required slug, Intent/feature paths, step-file prefix and helper location are carried in Slug, Acceptance and the submitted files; every binding uses the requested sentence prefix and no other Intent's bindings.
- Addressed, with existing boundary retained: `review/external.go:194–196` blocks external review on regeneration mismatch before starting a session. Full-content preservation for missing/different output is asserted on the generated-file material, not by requiring a blocked review to deliver a session. The existing blocking finding behavior is not replaced or weakened; matching output is exercised through the external entry point.
- No requested outcome is deliberately omitted or superseded. No conflict with protected implementation paths was found: implementation edits are in `review/generated.go` and relevant unprotected Go tests, not the acceptance artifacts or project configuration.

## Tests
- Successful regeneration without output must not summarise inherited bytes: add a focused regression alongside the generation tests using an approved successful no-op and assert kept full material, exercised by the first acceptance scenario (regression)
- Identical actual output must replace the generated contents with its digest: retain TestReviewInPartsSummarisesOnlyAVerifiedGeneratedFile and exercise persisted and delivered material through the second acceptance scenario (existing)
- Different actual output must retain contents and flag the regenerated digest: retain TestReviewInPartsBlocksOnAGeneratedFileThatDiffers and exercise full generated-file material plus both digests through the third acceptance scenario; update its missing-output fixture command and its approval/expected-message occurrences from rm to rm -f so the command still exits successfully after target removal (integration)
- Existing command approval, process environment, timeout and extraction behavior remain supported: keep the useful generation tests and run the affected review tests, the configured checks and make check before completion (existing)

## Feasibility
- The existing exact-command-approval test ran successfully with Go 1.27.2; its real go test JSON supplies the observer's run/pass event semantics. (probe 1: exit 0, 28.6 s)
- The first controls-generation probe rejected an incorrect count of fixture command occurrences before producing an artifact; the corrected generator checked all four occurrences and verified each unified patch with git apply --check. (probe 2: exit 1, 0.1 s; probe 3: exit 0, 0.3 s)
- evidence: {"id":"generated-output-observer","kind":"observer","inputs":[".kogen/intents/require-actual-generated-output/controls.json","features/steps/require-actual-generated-output__driver/probe_test.go.txt"],"observers":["features/steps/require-actual-generated-output__steps.js","features/steps/require-actual-generated-output__driver/probe_test.go.txt"],"checks":[{"name":"good","command":"\"$KOGEN_NODE\" features/steps/require-actual-generated-output__steps.js --good","exit":0,"output":"accepted no-output, matching-output and different-output fixtures\n"},{"name":"bad","command":"\"$KOGEN_NODE\" features/steps/require-actual-generated-output__steps.js --bad","exit":1,"output":"rejected inherited bytes, omitted matching digest and missing mismatch digest\n"}]}
