Feature: A model-submitted finding with a blank message is refused
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists. The progress of the review
  and the feedback the executor receives in round 2 carry the refusal of a finding whose message
  is empty or only whitespace after trimming.

  Scenario: A changes verdict whose only blocking finding has an empty message is refused
    Given review-finding-message-must-not-be-blank: the external review driver is built
    And review-finding-message-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 3, "severity": "blocking", "message": ""}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 3, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-message-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-message-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-message-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names "app.txt" at line 3 and says its message is empty
    And review-finding-message-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-message-must-not-be-blank: the recorded verdict is "changes" with 1 findings
    And review-finding-message-must-not-be-blank: the recorded finding messages are exactly "the defect"

  Scenario: An approve verdict carrying one note finding whose message is only spaces and a tab is refused
    Given review-finding-message-must-not-be-blank: the external review driver is built
    And review-finding-message-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [{"path": "app.txt", "line": 5, "severity": "note", "message": "  \t "}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When review-finding-message-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-message-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-message-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names "app.txt" at line 5 and says its message is empty
    And review-finding-message-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-message-must-not-be-blank: the recorded verdict is "approve" with 0 findings

  Scenario: A submission with two findings, one with a blank message and one with a message that is not a string, is refused with both problems
    Given review-finding-message-must-not-be-blank: the external review driver is built
    And review-finding-message-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 7, "severity": "blocking", "message": " \t "}, {"path": "app.txt", "line": 9, "severity": "blocking", "message": 5}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 7, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-message-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-message-must-not-be-blank: the executor received 2 rounds of input
    And review-finding-message-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted (first of 2 problems): " that names "app.txt" at line 7 and says its message is empty
    And review-finding-message-must-not-be-blank: the problems told in round 2 name "app.txt" at line 7 with an empty message and then give the problem of finding 2
    And review-finding-message-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid

  Scenario: A changes verdict whose blocking finding has the message "  needs a test  " with surrounding spaces is accepted
    Given review-finding-message-must-not-be-blank: the external review driver is built
    And review-finding-message-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 2, "severity": "blocking", "message": "  needs a test  "}]}
      ]
      """
    When review-finding-message-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-finding-message-must-not-be-blank: the executor received 1 rounds of input
    And review-finding-message-must-not-be-blank: the progress shows no not-accepted line
    And review-finding-message-must-not-be-blank: the review recorded no rejected verdict
    And review-finding-message-must-not-be-blank: the recorded verdict is "changes" with 1 findings
    And review-finding-message-must-not-be-blank: the recorded finding messages are exactly "  needs a test  "
