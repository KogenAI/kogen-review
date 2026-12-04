Feature: Refused review verdicts get a fair correction
  This feature covers the native reviewer's verdict validation: a requirement listed twice is merged and
  never approved by merging, and a refusal for a missing findings list names the field and shows a valid example.

  Background:
    Given review-rejected-verdict-gets-fair-correction: a model-free native verdict validator and a tracked app file

  Scenario: Conflicting duplicate requirement in a changes verdict
    When review-rejected-verdict-gets-fair-correction: the reviewer submits:
      """
      {"verdict":"changes","cannot_repair":"The confirmation call is not covered and scoped repair cannot proceed.","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"Unmet: The same applies to the native confirmation call."}],"requirements":[{"requirement":"The same applies to the native confirmation call.","evidence":"test","ref":"a_test.go","met":true},{"requirement":"The same applies to the native confirmation call.","evidence":"test","ref":"b_test.go","met":false}]}
      """
    Then review-rejected-verdict-gets-fair-correction: the verdict is accepted with exactly one stored requirement that is not met
    And review-rejected-verdict-gets-fair-correction: no problem says a requirement is listed twice

  Scenario: Conflicting duplicate requirement in an approve verdict
    When review-rejected-verdict-gets-fair-correction: the reviewer submits:
      """
      {"verdict":"approve","findings":[],"requirements":[{"requirement":"The same applies to the native confirmation call.","evidence":"test","ref":"a_test.go","met":true},{"requirement":"The same applies to the native confirmation call.","evidence":"test","ref":"b_test.go","met":false}]}
      """
    Then review-rejected-verdict-gets-fair-correction: the verdict is refused with a problem saying "is not met"
    And review-rejected-verdict-gets-fair-correction: no problem says a requirement is listed twice

  Scenario Outline: A refusal names the missing field and shows a valid example
    When review-rejected-verdict-gets-fair-correction: the reviewer submits:
      """
      {"verdict":"<verdict>"}
      """
    Then review-rejected-verdict-gets-fair-correction: the verdict is refused with a problem saying "findings"
    And review-rejected-verdict-gets-fair-correction: the refusal shows an example containing <fragment>
    Examples:
      | verdict | fragment                       |
      | approve | "verdict":"approve","findings":[] |
      | changes | "verdict":"changes"            |
      | changes | "severity":"blocking"          |
