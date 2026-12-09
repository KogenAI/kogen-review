Feature: A model-submitted finding with a blank path is refused by name
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists and has 12 lines. The
  progress of the review, the run log's review_allowance problems and the feedback the executor
  receives in round 2 name a finding whose path is empty or only whitespace.

  Scenario: A changes verdict whose first finding has path "" is refused with a correction
    Given review-finding-path-must-not-be-blank: the external review driver is built
    And review-finding-path-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "", "line": 3, "severity": "blocking", "message": "the defect"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 3, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-path-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-path-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-path-must-not-be-blank: the problems told in round 2 are exactly "finding 1: path is empty"
    And review-finding-path-must-not-be-blank: the recorded review_allowance problems are exactly "finding 1: path is empty"
    And review-finding-path-must-not-be-blank: the progress shows exactly one not-accepted line "kogen: review 1: verdict not accepted: finding 1: path is empty"
    And review-finding-path-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-path-must-not-be-blank: the recorded verdict is "changes" with 1 findings

  Scenario: A verdict whose second finding has a path of only spaces and tabs is refused with the position of that finding
    Given review-finding-path-must-not-be-blank: the external review driver is built
    And review-finding-path-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 2, "severity": "blocking", "message": "the defect"}, {"path": "  \t ", "line": 4, "severity": "note", "message": "a note"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 2, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-path-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-path-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-path-must-not-be-blank: the problems told in round 2 are exactly "finding 2: path is empty"
    And review-finding-path-must-not-be-blank: the recorded review_allowance problems are exactly "finding 2: path is empty"
    And review-finding-path-must-not-be-blank: the progress shows exactly one not-accepted line "kogen: review 1: verdict not accepted: finding 2: path is empty"
    And review-finding-path-must-not-be-blank: no told, shown or recorded problem contains "finding 1"
    And review-finding-path-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid

  Scenario: A verdict with a blank path on one finding and a non-integer line on the next is refused once
    Given review-finding-path-must-not-be-blank: the external review driver is built
    And review-finding-path-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "", "line": 1, "severity": "blocking", "message": "the defect"}, {"path": "app.txt", "line": "x", "severity": "blocking", "message": "another defect"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-path-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-path-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-path-must-not-be-blank: the progress shows exactly one not-accepted line "kogen: review 1: verdict not accepted (first of 2 problems): finding 1: path is empty"
    And review-finding-path-must-not-be-blank: the problems told in round 2 start with "finding 1: path is empty; finding 2: line must be an integer"
    And review-finding-path-must-not-be-blank: the recorded review_allowance problems are 2 and the first starts with "finding 1: path is empty"
    And review-finding-path-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
