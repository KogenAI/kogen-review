Feature: The correction of a refused external verdict shows a valid example
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. The feedback sent to the executor after a refused
  verdict lists the problems and then shows a valid example of a submission for the verdict the
  reviewer submitted (approve for approve or for no verdict, changes for changes), and still ends
  with the request to submit a corrected structured verdict.

  Scenario: An external reviewer submits a changes verdict whose finding is refused, for example a finding with a path outside the root
    Given external-review-correction-shows-valid-example: the external review driver is built
    And external-review-correction-shows-valid-example: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "findings": [{"path": "../outside.txt", "line": 1, "severity": "blocking", "message": "outside.txt is wrong"}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-correction-shows-valid-example: an external review with a round cap of 6 runs
    Then external-review-correction-shows-valid-example: the executor received 2 rounds of input
    And external-review-correction-shows-valid-example: the feedback of round 2 starts with "Not a valid verdict: "
    And external-review-correction-shows-valid-example: after the problem "../outside.txt is not a file of the repository" the feedback of round 2 shows this example and then ends with "Submit a corrected structured verdict.":
      """
      {"verdict":"changes","cannot_repair":"why scoped repair cannot proceed","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"the concrete defect"}]}
      """

  Scenario: An external reviewer submits an approve verdict that is refused
    Given external-review-correction-shows-valid-example: the external review driver is built
    And external-review-correction-shows-valid-example: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "app.txt is wrong"}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-correction-shows-valid-example: an external review with a round cap of 6 runs
    Then external-review-correction-shows-valid-example: the executor received 2 rounds of input
    And external-review-correction-shows-valid-example: the feedback of round 2 starts with "Not a valid verdict: "
    And external-review-correction-shows-valid-example: after the problem "an approve verdict cannot have blocking findings" the feedback of round 2 shows this example and then ends with "Submit a corrected structured verdict.":
      """
      {"verdict":"approve","findings":[]}
      """

  Scenario: An external reviewer's structured output names no verdict at all and is refused for that reason
    Given external-review-correction-shows-valid-example: the external review driver is built
    And external-review-correction-shows-valid-example: the fake executor returns these structured verdicts in order:
      """
      [
        {"findings": []},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-correction-shows-valid-example: an external review with a round cap of 6 runs
    Then external-review-correction-shows-valid-example: the executor received 2 rounds of input
    And external-review-correction-shows-valid-example: the feedback of round 2 starts with "Not a valid verdict: "
    And external-review-correction-shows-valid-example: after the problem "submit_review needs verdict (approve or changes) and a findings list; verdict must be approve or changes but was missing. A valid example: {\"verdict\":\"approve\",\"findings\":[]}" the feedback of round 2 shows this example and then ends with "Submit a corrected structured verdict.":
      """
      {"verdict":"approve","findings":[]}
      """

  Scenario: An external reviewer is refused a second time after the one correction
    Given external-review-correction-shows-valid-example: the external review driver is built
    And external-review-correction-shows-valid-example: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "findings": [{"path": "../outside.txt", "line": 1, "severity": "blocking", "message": "outside.txt is wrong"}]},
        {"verdict": "changes", "findings": [{"path": "../outside.txt", "line": 1, "severity": "blocking", "message": "outside.txt is wrong"}]},
        {"verdict": "changes", "findings": [{"path": "../outside.txt", "line": 1, "severity": "blocking", "message": "outside.txt is wrong"}]},
        {"verdict": "changes", "findings": [{"path": "../outside.txt", "line": 1, "severity": "blocking", "message": "outside.txt is wrong"}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When external-review-correction-shows-valid-example: an external review with a round cap of 8 runs
    Then external-review-correction-shows-valid-example: the review stopped as "candidate/review_invalid" with reason "rejected_verdict_exhausted"
    And external-review-correction-shows-valid-example: the rejected-verdict count is 4
    And external-review-correction-shows-valid-example: the executor received 4 rounds of input
    And external-review-correction-shows-valid-example: the queued approve was never read
