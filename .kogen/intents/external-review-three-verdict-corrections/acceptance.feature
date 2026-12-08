Feature: The external reviewer corrects a refused verdict up to three times
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. A verdict missing its verdict field is refused. A
  refused verdict is sent back for correction up to three times in a row; the fourth consecutive
  refusal ends the review as candidate/review_invalid with reason rejected_verdict_exhausted.

  Scenario: Third refused verdict still gets corrected. An external review whose fake executor returns a verdict missing its findings list three times and then a valid approve
    Given external-review-three-verdict-corrections: the external review driver is built
    And external-review-three-verdict-corrections: the fake executor returns these structured verdicts in order:
      """
      [
        {"findings": []},
        {"findings": []},
        {"findings": []},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-three-verdict-corrections: an external review with a round cap of 6 runs
    Then external-review-three-verdict-corrections: the review returned the approval with no stop
    And external-review-three-verdict-corrections: the executor received 4 rounds of input
    And external-review-three-verdict-corrections: the run log holds review_allowance events with why rejected_verdict for refusals "1, 2, 3"

  Scenario: Fourth refused verdict ends the review. An external review whose fake executor returns a refused verdict four times in a row, with a valid approve queued after them
    Given external-review-three-verdict-corrections: the external review driver is built
    And external-review-three-verdict-corrections: the fake executor returns these structured verdicts in order:
      """
      [
        {"findings": []},
        {"findings": []},
        {"findings": []},
        {"findings": []},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-three-verdict-corrections: an external review with a round cap of 6 runs
    Then external-review-three-verdict-corrections: the review stopped as "candidate/review_invalid" with reason "rejected_verdict_exhausted"
    And external-review-three-verdict-corrections: the rejected-verdict count is 4
    And external-review-three-verdict-corrections: the executor received 4 rounds of input
    And external-review-three-verdict-corrections: the queued approve was never read
    And external-review-three-verdict-corrections: the run log holds review_allowance events with why rejected_verdict for refusals "1, 2, 3"

  Scenario: Valid verdict resets the streak. An external review whose fake executor returns two refused verdicts, then a valid changes verdict with one blocking finding
    Given external-review-three-verdict-corrections: the external review driver is built
    And external-review-three-verdict-corrections: the fake executor returns these structured verdicts in order:
      """
      [
        {"findings": []},
        {"findings": []},
        {"verdict": "changes", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "app.txt is wrong"}]}
      ]
      """
    When external-review-three-verdict-corrections: an external review with a round cap of 6 runs
    Then external-review-three-verdict-corrections: the changes verdict with 1 blocking finding was returned and recorded as submitted
    And external-review-three-verdict-corrections: the run log holds review_allowance events with why rejected_verdict for refusals "1, 2"

  Scenario: Round limit still wins over corrections. An external review built with a round cap of 2 whose fake executor returns refused verdicts every round
    Given external-review-three-verdict-corrections: the external review driver is built
    And external-review-three-verdict-corrections: the fake executor returns these structured verdicts in order:
      """
      [
        {"findings": []},
        {"findings": []},
        {"findings": []},
        {"findings": []}
      ]
      """
    When external-review-three-verdict-corrections: an external review with a round cap of 2 runs
    Then external-review-three-verdict-corrections: the review stopped at the executor round limit with no Invalid record
    And external-review-three-verdict-corrections: the executor received 2 rounds of input
    And external-review-three-verdict-corrections: the account records 2 review requests
