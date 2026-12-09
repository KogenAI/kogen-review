Feature: A model-submitted requirements row with a blank ref is refused
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose file app.txt exists. The progress of the review,
  the feedback the executor receives in round 2 and the review record carry the refusal of a
  requirements row whose evidence is test, acceptance or probe and whose ref is empty or only
  whitespace after trimming.

  Scenario: An approve verdict whose only requirements row cites test evidence with a ref of three spaces is refused and then corrected
    Given review-requirement-ref-must-not-be-blank: the external review driver is built
    And review-requirement-ref-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "   ", "met": true}]},
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "  t  ", "met": true}]}
      ]
      """
    When review-requirement-ref-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-ref-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-ref-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the problem told in round 2 names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-ref-must-not-be-blank: the recorded verdict is "approve"
    And review-requirement-ref-must-not-be-blank: the recorded requirements rows are exactly:
      """
      [{"requirement": "Totals are rounded", "evidence": "test", "ref": "  t  ", "met": true}]
      """

  Scenario: A verdict whose second requirements row has acceptance evidence and a ref of one tab is refused with that row named
    Given review-requirement-ref-must-not-be-blank: the external review driver is built
    And review-requirement-ref-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "Tax is shown", "evidence": "acceptance", "ref": "\t", "met": true}]},
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "Tax is shown", "evidence": "test", "ref": "t", "met": true}]}
      ]
      """
    When review-requirement-ref-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-ref-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-ref-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 2 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the problem told in round 2 names requirements row 2 and says a ref is required
    And review-requirement-ref-must-not-be-blank: neither the progress line nor the feedback names requirements row 1 or repeats the text "Totals are rounded"
    And review-requirement-ref-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-ref-must-not-be-blank: the recorded verdict is "approve"
    And review-requirement-ref-must-not-be-blank: the recorded requirements rows are exactly:
      """
      [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "Tax is shown", "evidence": "test", "ref": "t", "met": true}]
      """

  Scenario: A changes verdict whose unmet requirement row has probe evidence and a ref of only spaces is refused although its blocking finding quotes the requirement
    Given review-requirement-ref-must-not-be-blank: the external review driver is built
    And review-requirement-ref-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "Totals are rounded is not met"}], "requirements": [{"requirement": "Totals are rounded", "evidence": "probe", "ref": "  ", "met": false}]},
        {"verdict": "changes", "cannot_repair": "scoped repair cannot proceed", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "Totals are rounded is not met"}], "requirements": [{"requirement": "Totals are rounded", "evidence": "probe", "ref": "sh probe.sh", "met": false}]}
      ]
      """
    When review-requirement-ref-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-ref-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-ref-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the problem told in round 2 names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-ref-must-not-be-blank: the recorded verdict is "changes"
    And review-requirement-ref-must-not-be-blank: the recorded requirements rows are exactly:
      """
      [{"requirement": "Totals are rounded", "evidence": "probe", "ref": "sh probe.sh", "met": false}]
      """

  Scenario: A submission with a row whose ref is blank and a later row whose met field is not a boolean is refused naming only the first bad row
    Given review-requirement-ref-must-not-be-blank: the external review driver is built
    And review-requirement-ref-must-not-be-blank: the fake executor returns these structured verdicts in order:
      """
      [
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "   ", "met": true}, {"requirement": "Tax is shown", "evidence": "test", "ref": "t", "met": "yes"}]},
        {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "Tax is shown", "evidence": "test", "ref": "t", "met": true}]}
      ]
      """
    When review-requirement-ref-must-not-be-blank: an external review with a round cap of 6 runs
    Then review-requirement-ref-must-not-be-blank: the executor received 2 rounds of input
    And review-requirement-ref-must-not-be-blank: the progress shows one not-accepted line starting with "kogen: review 1: verdict not accepted: " that names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: the problem told in round 2 names requirements row 1 and says a ref is required
    And review-requirement-ref-must-not-be-blank: neither the progress line nor the feedback names another row, the met problem or the text "Tax is shown"
    And review-requirement-ref-must-not-be-blank: the review recorded 1 rejected verdict and did not end as invalid
    And review-requirement-ref-must-not-be-blank: the recorded verdict is "approve"
    And review-requirement-ref-must-not-be-blank: the recorded requirements rows are exactly:
      """
      [{"requirement": "Totals are rounded", "evidence": "test", "ref": "t", "met": true}, {"requirement": "Tax is shown", "evidence": "test", "ref": "t", "met": true}]
      """
