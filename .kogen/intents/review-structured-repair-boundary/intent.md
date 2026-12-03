# Accept paraphrased review repair boundaries

Slug: review-structured-repair-boundary
Model: not applicable — this changes stateless verdict validation, not a lifecycle or state transition
Acceptance:
- .kogen/intents/review-structured-repair-boundary/acceptance.feature
- features/steps/review-structured-repair-boundary__steps.js
- features/steps/review-structured-repair-boundary__driver/main.go

Fix Issue f1230081-f0eb-4fbf-a4d8-83c5fcc71cb6: a substantive changes verdict must still contain a blocking path/line finding and nonempty concrete cannot_repair reason, but need not repeat the reason verbatim in the finding. Run 71322199 supplied a matching paraphrase twice and Review rejected it because of strings.Contains(message, reason): https://github.com/KogenAI/kogen-review/blob/2f71e0dee13045eba5315936b48955f1712d13cc/review/independent.go#L1496-L1512. Add focused model-free regression for paraphrase accepted and missing/empty reason or missing blocking finding rejected. No semantic checker. Preserve existing verification and review gates.

Remove the verbatim containment requirement in native submit_review validation, not the structured repair boundary. Continue requiring a concrete explanation of why scoped repair cannot proceed and a blocking finding naming a repository path and line. Do not add a semantic similarity checker, model request, new option or fallback. This change does not alter external-review behavior, repair verification, source-read requirements, requirement evidence, protected-file boundaries or approval of the exact verified tree.

## Decisions
- A substantive changes verdict must still contain a blocking path/line finding and nonempty concrete cannot_repair reason, but need not repeat the reason verbatim in the finding. No semantic checker. (source: request)
- Use review.Validate to exercise the native submit_review validation boundary without a model; preserve its returned reason and findings when accepted. (evidence: contract/validate_test.go; review/independent.go) (source: request)
- Update the existing rejection based solely on finding-message containment to the new accepted outcome; keep useful unrelated shape, evidence, source-read, verification and review tests and configured gates. (evidence: contract/validate_test.go; .kogen/project.yaml) (source: request)

## Source comparison
- Addressed: the complete Request above, including issue ID, Run 71322199, the historical source URL, paraphrase acceptance and structured rejection rules, maps to acceptance.feature's paraphrase scenario and two rejection outlines and to the focused regression work below.
- Superseded: review/independent.go lines 1505–1508 and contract/validate_test.go's rejection of a non-containing message impose literal containment. Only that condition and its obsolete test expectation are removed or updated; the concrete boundary policy remains.
- Addressed: no semantic checker and preservation of existing verification and review gates are explicit scope constraints in this contract. The local driver calls the real validator with all pinned material read rather than bypassing another validation stage.
- Omitted historical payload: the Request supplies no original reason or finding text from Run 71322199. The executable examples are explicitly synthetic matching paraphrases, not a claim to reproduce unavailable private bytes. No requested behavior is omitted or conflicting.

## Tests
- Paraphrased repair boundary: add focused model-free regression through review.Validate and the acceptance paraphrase scenario, asserting accepted changes and preserved structured reason and finding (regression)
- Missing or empty reason: add focused regression for absent, empty and whitespace-only cannot_repair with an otherwise valid blocking finding (regression)
- Missing blocking path/line finding: add focused regression for no findings, note-only findings and blocking findings missing path or line (regression)
- Existing gates: update only the obsolete containment expectation in TestValidateAcceptsTheVerdictShapes and preserve the remaining verification and review coverage and configured commands (existing)

## Feasibility
- The local model-free driver compiled successfully with go build -o /tmp/structured-repair-driver ./features/steps/review-structured-repair-boundary__driver (probe: exit 0).
- evidence: {"id":"structured-verdict-observer","kind":"observer","inputs":["features/steps/review-structured-repair-boundary__steps.js"],"observers":["features/steps/review-structured-repair-boundary__steps.js"],"checks":[{"name":"good","command":"\"$KOGEN_NODE\" features/steps/review-structured-repair-boundary__steps.js good","exit":0,"output":"observer controls passed\n"},{"name":"bad","command":"\"$KOGEN_NODE\" features/steps/review-structured-repair-boundary__steps.js bad","exit":1,"output":"rejected wrong verdict\n"}]}
