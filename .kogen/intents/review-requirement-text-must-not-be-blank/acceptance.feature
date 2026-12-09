Feature: A model-submitted requirements row with a blank requirement is refused
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists. The progress of the review,
  the feedback the executor receives in round 2 and the review record carry the refusal of a
  requirements row whose requirement is empty or only whitespace after trimming.

  Scenario: An approve verdict whose only requirements row has a requirement of three spaces is refused
    Given review-requirement-text-must-not-be-blank: the external review driver is built
    And review-requirement-text-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "   ", "evidence": "test", "ref": "t", "met": true}]},
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}]}
      ]
      """
    When review-requirement-text-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-text-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-text-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 1 and says requirement must be a non-empty string
    And review-requirement-text-must-not-be-blank: the problem told in round 2 names requirements row 1 and says requirement must be a non-empty string
    And review-requirement-text-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-text-must-not-be-blank: the recorded verdict is "approve"
    And review-requirement-text-must-not-be-blank: the recorded requirements are exactly one row with the text "Totals are rounded"

  Scenario: A changes verdict whose second requirements row has a requirement made of a tab and a newline is refused
    Given review-requirement-text-must-not-be-blank: the external review driver is built
    And review-requirement-text-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the defect"}], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "\t\n", "evidence": "test", "ref": "t", "met": true}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the defect"}], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}]}
      ]
      """
    When review-requirement-text-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-text-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-text-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 2 and says requirement must be a non-empty string
    And review-requirement-text-must-not-be-blank: the problem told in round 2 names requirements row 2 and says requirement must be a non-empty string
    And review-requirement-text-must-not-be-blank: neither the progress line nor the feedback repeats the valid requirement text "Totals are rounded"
    And review-requirement-text-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-text-must-not-be-blank: the recorded verdict is "changes"

  Scenario: A corrected submission after a blank-requirement refusal is recorded with the requirement text exactly as the corrected call sent it
    Given review-requirement-text-must-not-be-blank: the external review driver is built
    And review-requirement-text-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "  ", "evidence": "test", "ref": "t", "met": true}]},
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "  Totals are rounded  ", "evidence": "test", "ref": "t", "met": true}]}
      ]
      """
    When review-requirement-text-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-text-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-text-must-not-be-blank: the problem told in round 2 names requirements row 1 and says requirement must be a non-empty string
    And review-requirement-text-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-text-must-not-be-blank: the recorded verdict is "approve"
    And review-requirement-text-must-not-be-blank: the recorded requirements are exactly one row with the text "  Totals are rounded  "
