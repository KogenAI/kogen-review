Feature: Test the external review round limit
  This adds one model-free regression to contract/external_test.go using its fake executor.
  The configured limit and the executor's round semantics stay unchanged.

  Background:
    Given review-rejected-verdict-unicode-limit: the unmodified Go contract suite passes

  Scenario: Review stops at the round limit
    When review-rejected-verdict-unicode-limit: substituting another stop at maxRounds 1 after the first round ends without a valid verdict
    Then review-rejected-verdict-unicode-limit: one regression detects a stop other than the executor round-limit error

  Scenario: No second round is started
    This checks the counts in the very same regression that checks the error.
    When review-rejected-verdict-unicode-limit: substituting another stop at maxRounds 1 after the first round ends without a valid verdict
    Then review-rejected-verdict-unicode-limit: one regression detects a stop other than the executor round-limit error
    When review-rejected-verdict-unicode-limit: sending a second input before returning the same round-limit error
    Then review-rejected-verdict-unicode-limit: the same regression detects a second input to the fake executor
    When review-rejected-verdict-unicode-limit: reporting 2 review requests instead of 1 without sending a second input
    Then review-rejected-verdict-unicode-limit: the same regression detects the incorrect account
