Feature: A model-submitted finding line must be 1 or more
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists. The first verdict of each
  scenario carries a finding whose line is below 1; the feedback the executor receives in round 2
  carries the problem text of the refusal.

  Scenario: A reviewer submits a changes verdict whose one blocking finding cites an existing file with line 0
    Given review-finding-line-must-be-positive: the external review driver is built
    And review-finding-line-must-be-positive: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 0, "severity": "blocking", "message": "the defect"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-line-must-be-positive: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-positive: the executor received 2 rounds of input
    And review-finding-line-must-be-positive: the problem told in round 2 names "app.txt" and says the line must be 1 or more

  Scenario: When a reviewer submits an approve verdict with a note finding at line -3 on an existing file, the check refuses it
    Given review-finding-line-must-be-positive: the external review driver is built
    And review-finding-line-must-be-positive: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [{"path": "app.txt", "line": -3, "severity": "note", "message": "a remark"}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When review-finding-line-must-be-positive: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-positive: the executor received 2 rounds of input
    And review-finding-line-must-be-positive: the problem told in round 2 names "app.txt" and says the line must be 1 or more
    And review-finding-line-must-be-positive: the recorded verdict is "approve" with 0 findings

  Scenario: After a refusal for a non-positive line, the reviewer resubmits the same finding with line 5
    Given review-finding-line-must-be-positive: the external review driver is built
    And review-finding-line-must-be-positive: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 0, "severity": "blocking", "message": "the defect"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 5, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-line-must-be-positive: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-positive: the executor received 2 rounds of input
    And review-finding-line-must-be-positive: the problem told in round 2 names "app.txt" and says the line must be 1 or more
    And review-finding-line-must-be-positive: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-line-must-be-positive: the recorded verdict is "changes" with 1 findings
