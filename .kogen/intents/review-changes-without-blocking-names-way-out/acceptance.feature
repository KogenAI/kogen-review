Feature: A changes verdict with no blocking finding is told how to fix it
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose files app.txt (10 lines) and util.txt (6 lines)
  exist. The first verdict is a changes verdict that has no blocking finding, so the verdict rules
  refuse it; the progress of the review and the feedback the executor receives in round 2 carry
  the problem of the refusal. The second verdict is the corrected submission.

  Scenario: A changes verdict with an empty findings list is refused with a problem that offers both ways out
    Given review-changes-without-blocking-names-way-out: the external review driver is built
    And review-changes-without-blocking-names-way-out: the fake executor first returns the verdict below:
      """
      {"verdict": "changes", "findings": []}
      """
    And review-changes-without-blocking-names-way-out: the fake executor then returns the verdict below:
      """
      {"verdict": "approve", "findings": []}
      """
    When review-changes-without-blocking-names-way-out: an external review with a round cap of 6 runs
    Then review-changes-without-blocking-names-way-out: the executor received 2 rounds of input
    And review-changes-without-blocking-names-way-out: the problem told in round 2 begins with "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 has the word "blocking" after "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 has the word "approve" after "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 names no location after "a changes verdict needs at least one blocking finding"

  Scenario: A changes verdict whose only findings are a note at app.txt line 3 and a note at util.txt line 5 is refused naming both notes
    Given review-changes-without-blocking-names-way-out: the external review driver is built
    And review-changes-without-blocking-names-way-out: the fake executor first returns the verdict below:
      """
      {"verdict": "changes", "findings": [
        {"path": "app.txt", "line": 3, "severity": "note", "message": "first"},
        {"path": "util.txt", "line": 5, "severity": "note", "message": "second"}
      ]}
      """
    And review-changes-without-blocking-names-way-out: the fake executor then returns the verdict below:
      """
      {"verdict": "approve", "findings": []}
      """
    When review-changes-without-blocking-names-way-out: an external review with a round cap of 6 runs
    Then review-changes-without-blocking-names-way-out: the executor received 2 rounds of input
    And review-changes-without-blocking-names-way-out: the problem told in round 2 begins with "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 contains "app.txt:3"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 contains "util.txt:5"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 names "app.txt:3" before "util.txt:5"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 has the word "blocking" after "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 has the word "approve" after "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the first not-accepted progress line contains "a changes verdict needs at least one blocking finding"

  Scenario: A note finding without a string path in a refused changes verdict is named by its position
    Given review-changes-without-blocking-names-way-out: the external review driver is built
    And review-changes-without-blocking-names-way-out: the fake executor first returns the verdict below:
      """
      {"verdict": "changes", "findings": [
        {"path": 987654, "line": 2, "severity": "note", "message": "PRIVATE_NOTE_MARKER"}
      ]}
      """
    And review-changes-without-blocking-names-way-out: the fake executor then returns the verdict below:
      """
      {"verdict": "approve", "findings": []}
      """
    When review-changes-without-blocking-names-way-out: an external review with a round cap of 6 runs
    Then review-changes-without-blocking-names-way-out: the executor received 2 rounds of input
    And review-changes-without-blocking-names-way-out: the problem told in round 2 begins with "a changes verdict needs at least one blocking finding"
    And review-changes-without-blocking-names-way-out: the problem told in round 2 contains "finding 1"
    And review-changes-without-blocking-names-way-out: the feedback of round 2 does not contain "987654"
    And review-changes-without-blocking-names-way-out: the feedback of round 2 does not contain "PRIVATE_NOTE_MARKER"

  Scenario: A refused changes verdict counts as one rejected verdict and the corrected verdict is accepted
    Given review-changes-without-blocking-names-way-out: the external review driver is built
    And review-changes-without-blocking-names-way-out: the fake executor first returns the verdict below:
      """
      {"verdict": "changes", "findings": [
        {"path": "app.txt", "line": 3, "severity": "note", "message": "first"},
        {"path": "util.txt", "line": 5, "severity": "note", "message": "second"}
      ]}
      """
    And review-changes-without-blocking-names-way-out: the fake executor then returns the verdict below:
      """
      {"verdict": "changes", "findings": [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "first"},
        {"path": "util.txt", "line": 5, "severity": "note", "message": "second"}
      ]}
      """
    When review-changes-without-blocking-names-way-out: an external review with a round cap of 6 runs
    Then review-changes-without-blocking-names-way-out: the executor received 2 rounds of input
    And review-changes-without-blocking-names-way-out: the review spent exactly 1 rejected-verdict allowance
    And review-changes-without-blocking-names-way-out: the allowance of the refusal records exactly 1 problem
    And review-changes-without-blocking-names-way-out: the review showed exactly 1 not-accepted progress line
    And review-changes-without-blocking-names-way-out: the review recorded a changes verdict with exactly the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "first"},
        {"path": "util.txt", "line": 5, "severity": "note", "message": "second"}
      ]
      """
