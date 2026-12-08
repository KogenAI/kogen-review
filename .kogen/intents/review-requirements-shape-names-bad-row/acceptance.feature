Feature: A rejected requirements argument names the first bad row and field
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. The first verdict is an approve verdict whose
  requirements argument is malformed, so it is refused by the native verdict rules; the feedback
  the executor receives in round 2 carries the problem text of the refusal. The second verdict is
  a valid approve verdict.

  Scenario: A submission whose third requirements row has an evidence value outside test, acceptance, probe and none is rejected naming the row and field
    Given review-requirements-shape-names-bad-row: the external review driver is built
    And review-requirements-shape-names-bad-row: the fake executor first returns an approve verdict whose requirements are the JSON below, and then a valid approve verdict:
      """
      [
        {"requirement": "R1", "evidence": "test", "ref": "t1", "met": true},
        {"requirement": "R2", "evidence": "acceptance", "ref": "a1", "met": true},
        {"requirement": "R3", "evidence": "maybe", "ref": "t3", "met": true},
        {"requirement": "R4", "evidence": "unknown", "ref": "t4", "met": true}
      ]
      """
    When review-requirements-shape-names-bad-row: an external review with a round cap of 6 runs
    Then review-requirements-shape-names-bad-row: the executor received 2 rounds of input
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "row 3"
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "evidence"
    And review-requirements-shape-names-bad-row: the problem told in round 2 names row 3 and no other row

  Scenario: A submission with an acceptance row whose ref is an empty string is rejected naming that row and field
    Given review-requirements-shape-names-bad-row: the external review driver is built
    And review-requirements-shape-names-bad-row: the fake executor first returns an approve verdict whose requirements are the JSON below, and then a valid approve verdict:
      """
      [
        {"requirement": "R1", "evidence": "none", "ref": "", "met": true},
        {"requirement": "R2", "evidence": "acceptance", "ref": "", "met": true}
      ]
      """
    When review-requirements-shape-names-bad-row: an external review with a round cap of 6 runs
    Then review-requirements-shape-names-bad-row: the executor received 2 rounds of input
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "row 2"
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "ref"
    And review-requirements-shape-names-bad-row: the problem told in round 2 says a ref is required unless evidence is none
    And review-requirements-shape-names-bad-row: the problem told in round 2 names row 2 and no other row

  Scenario: A submission whose first row has met given as the string "true" and whose second row has an empty requirement is rejected naming only the first bad row
    Given review-requirements-shape-names-bad-row: the external review driver is built
    And review-requirements-shape-names-bad-row: the fake executor first returns an approve verdict whose requirements are the JSON below, and then a valid approve verdict:
      """
      [
        {"requirement": "R1", "evidence": "test", "ref": "t1", "met": "true"},
        {"requirement": "", "evidence": "test", "ref": "t2", "met": true}
      ]
      """
    When review-requirements-shape-names-bad-row: an external review with a round cap of 6 runs
    Then review-requirements-shape-names-bad-row: the executor received 2 rounds of input
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "row 1"
    And review-requirements-shape-names-bad-row: the problem told in round 2 mentions "met"
    And review-requirements-shape-names-bad-row: the problem told in round 2 says met must be a boolean
    And review-requirements-shape-names-bad-row: the problem told in round 2 does not mention "row 2"
    And review-requirements-shape-names-bad-row: the problem told in round 2 names row 1 and no other row

  Scenario: A submission whose requirements value is a JSON string rather than an array is rejected with the generic shape problem
    Given review-requirements-shape-names-bad-row: the external review driver is built
    And review-requirements-shape-names-bad-row: the fake executor first returns an approve verdict whose requirements are the JSON below, and then a valid approve verdict:
      """
      "R1"
      """
    When review-requirements-shape-names-bad-row: an external review with a round cap of 6 runs
    Then review-requirements-shape-names-bad-row: the executor received 2 rounds of input
    And review-requirements-shape-names-bad-row: the problem told in round 2 is exactly:
      """
      requirements must be a JSON array of objects with requirement (a non-empty string), evidence (test, acceptance, probe or none), ref (a string, non-empty unless evidence is none) and met (a boolean)
      """
    And review-requirements-shape-names-bad-row: the problem told in round 2 names no row
