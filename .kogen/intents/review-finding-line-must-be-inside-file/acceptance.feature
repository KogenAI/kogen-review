Feature: A review finding whose line is past the end of its file is refused
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt has a known number of lines. The
  progress of the review and the feedback the executor receives in round 2 carry the refusal of a
  finding whose line is greater than the number of lines of its file.

  Scenario: A blocking finding past the end of a file is refused
    Given review-finding-line-must-be-inside-file: the external review driver is built
    And review-finding-line-must-be-inside-file: the candidate file app.txt holds 20 lines ending in a newline
    And review-finding-line-must-be-inside-file: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 21, "severity": "blocking", "message": "the defect"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 20, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-line-must-be-inside-file: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-inside-file: the executor received 2 rounds of input
    And review-finding-line-must-be-inside-file: the progress and the problems told in round 2 name "app.txt" at line 21 and the file's 20 lines
    And review-finding-line-must-be-inside-file: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-line-must-be-inside-file: the recorded verdict is "changes" with 1 findings
    And review-finding-line-must-be-inside-file: the recorded finding lines are exactly "[20]"

  Scenario: A blocking finding on the last line of a file is accepted
    Given review-finding-line-must-be-inside-file: the external review driver is built
    And review-finding-line-must-be-inside-file: the candidate file app.txt holds 20 lines ending in a newline
    And review-finding-line-must-be-inside-file: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 20, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-line-must-be-inside-file: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-inside-file: the executor received 1 rounds of input
    And review-finding-line-must-be-inside-file: the progress shows no not-accepted line
    And review-finding-line-must-be-inside-file: the review recorded no rejected verdict
    And review-finding-line-must-be-inside-file: the recorded verdict is "changes" with 1 findings
    And review-finding-line-must-be-inside-file: the recorded finding lines are exactly "[20]"

  Scenario: A blocking finding on the last line of a file with no final newline is accepted
    Given review-finding-line-must-be-inside-file: the external review driver is built
    And review-finding-line-must-be-inside-file: the candidate file app.txt holds 20 lines with no newline after the last
    And review-finding-line-must-be-inside-file: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 20, "severity": "blocking", "message": "the defect"}]}
      ]
      """
    When review-finding-line-must-be-inside-file: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-inside-file: the executor received 1 rounds of input
    And review-finding-line-must-be-inside-file: the progress shows no not-accepted line
    And review-finding-line-must-be-inside-file: the review recorded no rejected verdict
    And review-finding-line-must-be-inside-file: the recorded finding lines are exactly "[20]"

  Scenario: A note finding past the end of a file is refused
    Given review-finding-line-must-be-inside-file: the external review driver is built
    And review-finding-line-must-be-inside-file: the candidate file app.txt holds 20 lines with no newline after the last
    And review-finding-line-must-be-inside-file: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [{"path": "app.txt", "line": 500, "severity": "note", "message": "a remark"}]},
        {"verdict": "approve", "findings": []}
      ]
      """
    When review-finding-line-must-be-inside-file: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-inside-file: the executor received 2 rounds of input
    And review-finding-line-must-be-inside-file: the progress and the problems told in round 2 name "app.txt" at line 500 and the file's 20 lines
    And review-finding-line-must-be-inside-file: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-line-must-be-inside-file: the recorded verdict is "approve" with 0 findings

  Scenario: A verdict mixing a valid and an invalid finding is refused whole
    Given review-finding-line-must-be-inside-file: the external review driver is built
    And review-finding-line-must-be-inside-file: the candidate file app.txt holds 20 lines ending in a newline
    And review-finding-line-must-be-inside-file: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 3, "severity": "blocking", "message": "inside"}, {"path": "app.txt", "line": 40, "severity": "blocking", "message": "outside"}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 5, "severity": "blocking", "message": "corrected"}]}
      ]
      """
    When review-finding-line-must-be-inside-file: an external review with a round cap of 6 runs
    Then review-finding-line-must-be-inside-file: the executor received 2 rounds of input
    And review-finding-line-must-be-inside-file: the progress and the problems told in round 2 name "app.txt" at line 40 and the file's 20 lines
    And review-finding-line-must-be-inside-file: the problem names no line 3
    And review-finding-line-must-be-inside-file: the review recorded 1 rejected verdict and did not end as invalid
    And review-finding-line-must-be-inside-file: the recorded finding lines are exactly "[5]"
