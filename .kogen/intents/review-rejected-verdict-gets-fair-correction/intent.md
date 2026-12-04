# Give refused review verdicts a fair correction

Slug: review-rejected-verdict-gets-fair-correction
Model: not applicable — this changes stateless verdict validation and a bounded retry counter, not a lifecycle with interacting states
Acceptance:
- .kogen/intents/review-rejected-verdict-gets-fair-correction/acceptance.feature
- features/steps/review-rejected-verdict-gets-fair-correction__steps.js
- features/steps/review-rejected-verdict-gets-fair-correction__driver/main.go

Issue 35845063 (recurrence of f0de999f): native kogen-review sends a refused `submit_review` back once and a second refusal ends the review as `candidate/review_invalid` (`rejected_verdict_exhausted`), after which Build allows one fresh review. Builds e4901375 and 876cf896 lost hours this way, on a missing `findings` list, on a requirement listed twice, and on unread pinned parts. This change gives the native reviewer a fair chance to correct a refused verdict and stops refusing a harmless requirement duplicate. Scope is kogen-review only.

Changes, all in the native reviewer (`review/independent.go`, `review/invalid.go`, `review/reminder.go`):

1. A requirement listed more than once (same identity: text trimmed, whitespace collapsed, case ignored) is merged into one stored requirement. When the entries differ, `met` is false if any entry is false (met false wins), and the stored evidence and ref are those of an unmet entry. The "is listed twice" refusal is removed. Because the merged requirement is unmet, an approve is refused as "is not met", and a changes verdict is accepted only when a blocking finding quotes it, as today.
2. A refused verdict may be corrected up to 3 times: the 1st, 2nd and 3rd refusal each send the problems back and record a `review_allowance` event with why `rejected_verdict`; the 4th consecutive refusal ends the review as `candidate/review_invalid` with reason `rejected_verdict_exhausted` and `rejected_verdicts` 4. The cap is a constant, not a setting. The count of the reopened-review baseline (`RejectedBase`) keeps its meaning.
3. The refusal for a submission missing or mis-typing `findings` (or `verdict`) names the missing field and carries a minimal valid example call for the intended verdict: for approve, `findings` may be `[]`; for changes, one blocking finding with `path`, `line`, `severity` and `message`.
4. A refusal whose only problem is unread pinned parts does not consume a correction when reading made progress (the unread count fell, existing exemption path); a refusal with no reading progress consumes one and is bounded by the same cap.
5. Every protective refusal stays: unread pinned parts, unmet or unproven requirement, approve with a blocking finding, and every other refusal in `validate`. No refusal path becomes an approval: a verdict `approve` is returned only when validation returned no problems.

## Decisions
- A requirement listed twice is merged by identity into one stored requirement; met false wins, so merging never approves an unmet requirement, and the "is listed twice" refusal is deleted completely with no alias. (evidence: review/independent.go; review/quoted_requirement_test.go) (source: request)
- The correction budget is 3 refused verdicts that are sent back; the 4th ends the review as rejected_verdict_exhausted with rejected_verdicts 4. It is a fixed constant, no option. The request states "up to 3 times" and the 4-refusals-ends scenario. (evidence: review/independent.go; review/invalid.go) (source: request)
- The missing-field refusal text includes the field name and a minimal valid example call for the verdict; the exact wording beyond those two elements is the Builder's choice. (evidence: review/independent.go; review/reminder.go) (assumption: the example is attached to the existing "submit_review needs verdict ... and a findings list" problem; the reviewer prompt golden files are untouched unless the tool definition changes) (source: request)
- Unread-part refusals keep the existing progress exemption (`unread_progress_exempt`, `PrevUnread`): they consume a correction only when no part was read, under the same cap of 3. (evidence: review/independent.go; review/parts.go) (source: request)
- Acceptance drives the real `review.Validate` through a model-free driver for requirement merging and refusal text; the retry cap and the unread-count behavior run through the scripted-Env review loop, which the contract suite already builds, so they are covered by regression tests in contract/ rather than by a new standalone Env in the driver. controls.json is deferred for that reason. (evidence: contract/independent_test.go; contract/helper_test.go; features/steps/review-structured-repair-boundary__driver/main.go) (assumption: the owner accepts retry-cap proof in the Go contract tests plus ordinary delivery review, not in cucumber) (source: request)
- Existing contract tests that pin the old allowance of 1 (for example contract/independent_test.go, contract/required_budget_test.go, contract/external_test.go expectations of rejected_verdict_exhausted after the second refusal, contract/validate_test.go's "listed twice" and bare findings text) are updated to the new behavior; the external reviewer is unaffected only if it uses its own counter, otherwise it shares the same cap. (evidence: contract/independent_test.go; contract/required_budget_test.go; contract/external_test.go; contract/validate_test.go) (assumption: external-review rejection counts follow the shared converse loop; Build confirms and updates the exact expectations) (source: request)

## Source comparison
- Addressed: scenario 1 (merge, met false wins, approve refused as not met, no "listed twice") maps to acceptance.feature scenarios "Conflicting duplicate requirement in a changes verdict" and "Conflicting duplicate requirement in an approve verdict".
- Addressed: scenario 4 (refusal names the missing field and shows a valid example) maps to the outline "A refusal names the missing field and shows a valid example".
- Addressed through Go regression tests (not cucumber): scenario 2 (correct up to 3 times, review_allowance rejected_verdict at 1 and 2, no review_invalid), scenario 3 (4 refusals end invalid with rejected_verdicts 4), scenario 5 (unread parts count only with no reading progress), and scenario 6 (no approve unless validation passed, checked across them).
- Preserved: refusals for unread pinned parts, unmet or unproven requirements and approve with a blocking finding; kogen-review only, adoption through ordinary delivery.

## Tests
- Duplicate requirement merge: acceptance scenarios drive review.Validate with a changes and an approve submission listing the same requirement as met true and met false (scenario)
- Merge unit case: extend review/quoted_requirement_test.go with the duplicate-requirement merge, met false winning (unit)
- Refusal text with example: acceptance outline for approve and changes missing findings, and update the contract/validate_test.go expectation of the bare findings text (scenario)
- Correction budget of 3: scripted-model regression in contract/ where two missing-findings calls then a valid verdict returns the verdict with review_allowance rejected_verdict at rejections 1 and 2 and no review_invalid event (regression)
- Cap bounds: scripted-model regression in contract/ where 4 consecutive refused verdicts end candidate/review_invalid rejected_verdict_exhausted with rejected_verdicts 4 and no recorded verdict (regression)
- Unread parts: scripted-model regression in contract/ where a changes verdict with many unread parts followed by progressing read_file calls is accepted, and 4 verdicts with no new reads end invalid (regression)
- No refusal becomes an approval: the above regressions assert that every approve in the run log came from a validation without problems (regression)
- Old allowance expectations: update the existing contract tests that pin one correction (existing)

## Feasibility
- none
