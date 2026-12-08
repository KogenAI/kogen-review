Feature: An external review reminds the reviewer once after a round without a verdict
  This feature drives review.NewExternal over a fake executor, reviewing a saved Git candidate.
  A round of the fake executor either returns a structured verdict or ends without one. The
  first round without a verdict is answered with the reviewer reminder as the feedback of the
  next round, and only a second round without a verdict ends the review.

  Scenario: A reviewer that finishes its first round without a verdict and then submits a valid approve is approved
    Given external-review-no-verdict-reminder: the external review driver is built
    And external-review-no-verdict-reminder: the fake executor runs these rounds in order, "no_call" being a round that ends without a verdict:
      """
      [
        "no_call",
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-no-verdict-reminder: an external review with a round cap of 6 runs
    Then external-review-no-verdict-reminder: the review returned the verdict "approve"
    And external-review-no-verdict-reminder: the executor received 2 rounds of input
    And external-review-no-verdict-reminder: the review did not stop as invalid
    And external-review-no-verdict-reminder: the run log has 1 review_allowance event with why "no_tool_turn"

  Scenario: When the reviewer finishes two rounds in a row without a verdict, the review ends after the second
    Given external-review-no-verdict-reminder: the external review driver is built
    And external-review-no-verdict-reminder: the fake executor runs these rounds in order, "no_call" being a round that ends without a verdict:
      """
      [
        "no_call",
        "no_call",
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-no-verdict-reminder: an external review with a round cap of 6 runs
    Then external-review-no-verdict-reminder: the executor received 2 rounds of input
    And external-review-no-verdict-reminder: the review stopped as "candidate/review_invalid" with reason "executor_no_call"
    And external-review-no-verdict-reminder: the invalid record shows a no-tool reminder count of 1
    And external-review-no-verdict-reminder: the queued approve was never read

  Scenario: The reminder goes back to the executor as the feedback of the second round
    Given external-review-no-verdict-reminder: the external review driver is built
    And external-review-no-verdict-reminder: the fake executor runs these rounds in order, "no_call" being a round that ends without a verdict:
      """
      [
        "no_call",
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-no-verdict-reminder: an external review with a round cap of 6 runs
    Then external-review-no-verdict-reminder: the input of round 2 contains "Call submit_review."

  Scenario: A round without a verdict that follows a refused verdict still gets its one reminder, and the refused-verdict corrections are not used up by it
    Given external-review-no-verdict-reminder: the external review driver is built
    And external-review-no-verdict-reminder: the fake executor runs these rounds in order, "no_call" being a round that ends without a verdict:
      """
      [
        {"findings": []},
        "no_call",
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-no-verdict-reminder: an external review with a round cap of 6 runs
    Then external-review-no-verdict-reminder: the review returned the verdict "approve"
    And external-review-no-verdict-reminder: the executor received 3 rounds of input
    And external-review-no-verdict-reminder: the review did not stop as invalid
    And external-review-no-verdict-reminder: the run log has 1 review_allowance event with why "rejected_verdict"
    And external-review-no-verdict-reminder: the run log has 1 review_allowance event with why "no_tool_turn"
    And external-review-no-verdict-reminder: the input of round 3 contains "Call submit_review."
