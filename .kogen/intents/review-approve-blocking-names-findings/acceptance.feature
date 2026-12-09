Feature: An approve verdict with blocking findings is refused naming them
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose files app.txt (10 lines) and util.txt (6 lines)
  exist. The first verdict is an approve verdict that has blocking findings, so the native verdict
  rules refuse it; the progress of the review and the feedback the executor receives in round 2
  carry the problem of the refusal. The second verdict is the corrected submission.

  Scenario: An approve verdict with one blocking finding at app.txt line 3 is refused with a problem that names app.txt:3
    Given review-approve-blocking-names-findings: the external review driver is built
    And review-approve-blocking-names-findings: the fake executor first returns an approve verdict with the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "wrong"}
      ]
      """
    And review-approve-blocking-names-findings: the fake executor then returns an approve verdict with the findings below:
      """
      []
      """
    When review-approve-blocking-names-findings: an external review with a round cap of 6 runs
    Then review-approve-blocking-names-findings: the executor received 2 rounds of input
    And review-approve-blocking-names-findings: the first not-accepted progress line contains "app.txt:3"
    And review-approve-blocking-names-findings: the review spent exactly 1 rejected-verdict allowance

  Scenario: An approve verdict with a blocking finding at app.txt line 3, a note finding at app.txt line 9 and a blocking finding at util.txt line 5 is refused naming both blocking locations
    Given review-approve-blocking-names-findings: the external review driver is built
    And review-approve-blocking-names-findings: the fake executor first returns an approve verdict with the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "first"},
        {"path": "app.txt", "line": 9, "severity": "note", "message": "second"},
        {"path": "util.txt", "line": 5, "severity": "blocking", "message": "third"}
      ]
      """
    And review-approve-blocking-names-findings: the fake executor then returns an approve verdict with the findings below:
      """
      []
      """
    When review-approve-blocking-names-findings: an external review with a round cap of 6 runs
    Then review-approve-blocking-names-findings: the executor received 2 rounds of input
    And review-approve-blocking-names-findings: the problem told in round 2 contains "app.txt:3"
    And review-approve-blocking-names-findings: the problem told in round 2 contains "util.txt:5"
    And review-approve-blocking-names-findings: the problem told in round 2 names "app.txt:3" before "util.txt:5"
    And review-approve-blocking-names-findings: the problem told in round 2 does not contain "app.txt:9"

  Scenario: The refusal of an approve verdict with a blocking finding tells the reviewer how to correct it
    Given review-approve-blocking-names-findings: the external review driver is built
    And review-approve-blocking-names-findings: the fake executor first returns an approve verdict with the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "wrong"}
      ]
      """
    And review-approve-blocking-names-findings: the fake executor then returns an approve verdict with the findings below:
      """
      []
      """
    When review-approve-blocking-names-findings: an external review with a round cap of 6 runs
    Then review-approve-blocking-names-findings: the executor received 2 rounds of input
    And review-approve-blocking-names-findings: the problem told in round 2 has the word "note"
    And review-approve-blocking-names-findings: the problem told in round 2 has the word "changes"

  Scenario: After the refusal, an approve verdict whose finding is resubmitted with severity note is accepted
    Given review-approve-blocking-names-findings: the external review driver is built
    And review-approve-blocking-names-findings: the fake executor first returns an approve verdict with the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "blocking", "message": "wrong"}
      ]
      """
    And review-approve-blocking-names-findings: the fake executor then returns an approve verdict with the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "note", "message": "wrong"}
      ]
      """
    When review-approve-blocking-names-findings: an external review with a round cap of 6 runs
    Then review-approve-blocking-names-findings: the executor received 2 rounds of input
    And review-approve-blocking-names-findings: the review recorded an approve verdict with exactly the findings below:
      """
      [
        {"path": "app.txt", "line": 3, "severity": "note", "message": "wrong"}
      ]
      """
    And review-approve-blocking-names-findings: the review showed exactly 1 not-accepted progress line
