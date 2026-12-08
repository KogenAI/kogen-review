Feature: The final invalid review event records the capped problems
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. An approve verdict whose requirements are not met is
  refused with one problem per requirement. The fourth consecutive refused verdict ends the review
  as candidate/review_invalid and writes the final review event with verdict invalid. That event
  records the same capped problems as the review_allowance events: at most the first 10, each cut
  at 300 runes with no marker.

  Scenario: An external review ended by a fourth refused verdict whose only problem is 500 runes long writes a final invalid review event with that problem cut to its first 300 runes
    Given review-invalid-event-caps-problems: the external review driver is built
    And review-invalid-event-caps-problems: the fake executor returns four refused approve verdicts in a row, each with 1 unmet requirements named R1, R2 and so on, whose problems are each 500 runes long, and then a valid approve verdict
    When review-invalid-event-caps-problems: an external review with a round cap of 8 runs
    Then review-invalid-event-caps-problems: the review ended as candidate/review_invalid after 4 rounds of input
    And review-invalid-event-caps-problems: the hand-off of the stopped review keeps 1 problems of 500 runes each
    And review-invalid-event-caps-problems: the final invalid review event records 1 problems of 300 runes each
    And review-invalid-event-caps-problems: the first problem of the final invalid review event is "requirement \"R1" followed by 285 times "é"

  Scenario: A fourth refused verdict that yields twelve problems writes a final invalid review event listing only the first ten, in order
    Given review-invalid-event-caps-problems: the external review driver is built
    And review-invalid-event-caps-problems: the fake executor returns four refused approve verdicts in a row, each with 12 unmet requirements named R1, R2 and so on, whose problems are each 100 runes long, and then a valid approve verdict
    When review-invalid-event-caps-problems: an external review with a round cap of 8 runs
    Then review-invalid-event-caps-problems: the review ended as candidate/review_invalid after 4 rounds of input
    And review-invalid-event-caps-problems: the problems of the final invalid review event are those of the requirements "R1,R2,R3,R4,R5,R6,R7,R8,R9,R10" in order
    And review-invalid-event-caps-problems: the final invalid review event does not mention "requirement \"R11é"
    And review-invalid-event-caps-problems: the final invalid review event does not mention "requirement \"R12é"

  Scenario: The final invalid review event of that exhausted review carries the same problems as the last review allowance event written for the same refusal
    Given review-invalid-event-caps-problems: the external review driver is built
    And review-invalid-event-caps-problems: the fake executor returns four refused approve verdicts in a row, each with 12 unmet requirements named R1, R2 and so on, whose problems are each 500 runes long, and then a valid approve verdict
    When review-invalid-event-caps-problems: an external review with a round cap of 8 runs
    Then review-invalid-event-caps-problems: the review ended as candidate/review_invalid after 4 rounds of input
    And review-invalid-event-caps-problems: the problems of the final invalid review event equal, entry for entry, the 10 problems of the last review_allowance event with why "rejected_verdict"
    And review-invalid-event-caps-problems: the final invalid review event records 10 problems of 300 runes each
