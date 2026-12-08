Feature: The correction of a refused external verdict tells the reviewer the capped problems
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. An approve verdict whose requirements are not met is
  refused with one problem per requirement. The feedback sent to the executor in the next round
  lists the same problems the run log records in the review_allowance event of the refusal: at
  most the first 10, each cut at 300 runes, followed by a valid example and the request to submit
  a corrected structured verdict.

  Scenario: A refused external verdict with one problem of 500 runes is corrected with that problem cut to 300 runes
    Given external-review-correction-caps-told-problems: the external review driver is built
    And external-review-correction-caps-told-problems: the fake executor first returns an approve verdict with 1 unmet requirements named R1, R2 and so on, each 500 runes long, and then a valid approve verdict
    When external-review-correction-caps-told-problems: an external review with a round cap of 6 runs
    Then external-review-correction-caps-told-problems: the executor received 2 rounds of input
    And external-review-correction-caps-told-problems: the feedback of round 2 tells 1 problems of 300 runes each
    And external-review-correction-caps-told-problems: the first problem told in round 2 is "requirement \"R1" followed by 285 times "é"
    And external-review-correction-caps-told-problems: the feedback of round 2 ends with:
      """
      . A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.
      """

  Scenario: A refused external verdict that yields twelve problems is corrected with only the first ten
    Given external-review-correction-caps-told-problems: the external review driver is built
    And external-review-correction-caps-told-problems: the fake executor first returns an approve verdict with 12 unmet requirements named R1, R2 and so on, each 100 runes long, and then a valid approve verdict
    When external-review-correction-caps-told-problems: an external review with a round cap of 6 runs
    Then external-review-correction-caps-told-problems: the executor received 2 rounds of input
    And external-review-correction-caps-told-problems: the problems told in round 2 are those of the requirements "R1,R2,R3,R4,R5,R6,R7,R8,R9,R10" in order
    And external-review-correction-caps-told-problems: the feedback of round 2 does not mention "requirement \"R11é"
    And external-review-correction-caps-told-problems: the feedback of round 2 does not mention "requirement \"R12é"
    And external-review-correction-caps-told-problems: the feedback of round 2 ends with:
      """
      . A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.
      """

  Scenario: The problems told to the reviewer match the problems recorded for that refusal
    Given external-review-correction-caps-told-problems: the external review driver is built
    And external-review-correction-caps-told-problems: the fake executor first returns an approve verdict with 12 unmet requirements named R1, R2 and so on, each 400 runes long, and then a valid approve verdict
    When external-review-correction-caps-told-problems: an external review with a round cap of 6 runs
    Then external-review-correction-caps-told-problems: the executor received 2 rounds of input
    And external-review-correction-caps-told-problems: the review_allowance event with why "rejected_verdict" records 10 problems that equal, line for line, the problems told in round 2
    And external-review-correction-caps-told-problems: the feedback of round 2 tells 10 problems of 300 runes each
