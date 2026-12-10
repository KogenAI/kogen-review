Feature: A rejected review verdict shows every problem in the progress output
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate. An approve verdict whose requirements are not met is
  refused with one problem per requirement, and the review shows the refusal in its progress
  output. The last scenario runs the configured checks of the project.

  Scenario: All problems shown
    Given kogen-review-show-all-problems: the external review driver is built
    And kogen-review-show-all-problems: the fake executor first returns an approve verdict with 3 unmet requirements named R1, R2 and so on, each 400 runes long, and then a valid approve verdict
    When kogen-review-show-all-problems: an external review with a round cap of 6 runs
    Then kogen-review-show-all-problems: the rejection line of the progress is "kogen: review 1: verdict not accepted (3 problems)"
    And kogen-review-show-all-problems: the 3 lines after the rejection line are the problems of requirements R1 to R3 in order and no other progress line is a problem
    And kogen-review-show-all-problems: the 3 problem lines are each cut to at most 160 runes and keep their reason

  Scenario: Single problem unchanged
    Given kogen-review-show-all-problems: the external review driver is built
    And kogen-review-show-all-problems: the fake executor first returns an approve verdict with 1 unmet requirements named R1, R2 and so on, each 2 runes long, and then a valid approve verdict
    When kogen-review-show-all-problems: an external review with a round cap of 6 runs
    Then kogen-review-show-all-problems: the rejection line of the progress is "kogen: review 1: verdict not accepted: requirement \"R1\" is not met: repair it, or submit changes with a blocking finding that quotes it"
    And kogen-review-show-all-problems: the progress has no separate problem line

  Scenario: Existing checks
    Given kogen-review-show-all-problems: the checks of .kogen/project.yaml are format, compile, vet and go-test
    Then kogen-review-show-all-problems: no test asserts the retired wording "(first of"
    And kogen-review-show-all-problems: the format, compile and vet checks pass
    And kogen-review-show-all-problems: the go-test check passes for the review and contract packages
