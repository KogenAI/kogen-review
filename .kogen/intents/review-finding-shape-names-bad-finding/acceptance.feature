Feature: A rejected finding names its position and first wrong field
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists. The first verdict is an
  approve verdict whose findings list holds a malformed finding, so it is refused by the native
  verdict rules; the feedback the executor receives in round 2 carries the problem text of the
  refusal. The second verdict is a valid approve verdict.

  Scenario: A verdict whose third finding has a severity of "major" is rejected naming the finding and the field
    Given review-finding-shape-names-bad-finding: the external review driver is built
    And review-finding-shape-names-bad-finding: the fake executor first returns an approve verdict whose findings are the JSON below, and then a valid approve verdict:
      """
      [
        {"path": "app.txt", "line": 1, "severity": "note", "message": "first"},
        {"path": "app.txt", "line": 2, "severity": "note", "message": "second"},
        {"path": "app.txt", "line": 3, "severity": "major", "message": "third"}
      ]
      """
    When review-finding-shape-names-bad-finding: an external review with a round cap of 6 runs
    Then review-finding-shape-names-bad-finding: the executor received 2 rounds of input
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "finding 3"
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "severity"
    And review-finding-shape-names-bad-finding: the problem told in round 2 says severity must be blocking or note
    And review-finding-shape-names-bad-finding: the problem told in round 2 names finding 3 and no other finding

  Scenario: A verdict whose first finding has a line given as the string "12" and whose second finding has no message is rejected naming only the first bad finding
    Given review-finding-shape-names-bad-finding: the external review driver is built
    And review-finding-shape-names-bad-finding: the fake executor first returns an approve verdict whose findings are the JSON below, and then a valid approve verdict:
      """
      [
        {"path": "app.txt", "line": "12", "severity": "note", "message": "first"},
        {"path": "app.txt", "line": 2, "severity": "note"}
      ]
      """
    When review-finding-shape-names-bad-finding: an external review with a round cap of 6 runs
    Then review-finding-shape-names-bad-finding: the executor received 2 rounds of input
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "finding 1"
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "line"
    And review-finding-shape-names-bad-finding: the problem told in round 2 says line must be an integer
    And review-finding-shape-names-bad-finding: the problem told in round 2 does not mention "finding 2"
    And review-finding-shape-names-bad-finding: the problem told in round 2 names finding 1 and no other finding

  Scenario: A findings list whose second entry is a bare string rather than an object is rejected naming that position
    Given review-finding-shape-names-bad-finding: the external review driver is built
    And review-finding-shape-names-bad-finding: the fake executor first returns an approve verdict whose findings are the JSON below, and then a valid approve verdict:
      """
      [
        {"path": "app.txt", "line": 1, "severity": "note", "message": "first"},
        "second"
      ]
      """
    When review-finding-shape-names-bad-finding: an external review with a round cap of 6 runs
    Then review-finding-shape-names-bad-finding: the executor received 2 rounds of input
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "finding 2"
    And review-finding-shape-names-bad-finding: the problem told in round 2 names finding 2 and no other finding
    And review-finding-shape-names-bad-finding: the problem told in round 2 ends with:
      """
      each finding needs path (string), line (integer), severity (blocking or note) and message
      """

  Scenario: A verdict with a bad finding whose message text is the marker PRIVATE_FINDING_MARKER in a finding with a path that is a number is rejected without echoing submitted values
    Given review-finding-shape-names-bad-finding: the external review driver is built
    And review-finding-shape-names-bad-finding: the fake executor first returns an approve verdict whose findings are the JSON below, and then a valid approve verdict:
      """
      [
        {"path": 12345, "line": 1, "severity": "note", "message": "PRIVATE_FINDING_MARKER"}
      ]
      """
    When review-finding-shape-names-bad-finding: an external review with a round cap of 6 runs
    Then review-finding-shape-names-bad-finding: the executor received 2 rounds of input
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "finding 1"
    And review-finding-shape-names-bad-finding: the problem told in round 2 mentions "path"
    And review-finding-shape-names-bad-finding: the problem told in round 2 does not mention "PRIVATE_FINDING_MARKER"
    And review-finding-shape-names-bad-finding: the problem told in round 2 does not mention "12345"
