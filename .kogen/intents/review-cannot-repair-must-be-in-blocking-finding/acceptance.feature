Feature: A native changes verdict is refused unless its cannot_repair reason is in a blocking finding
  This feature drives review.Independent over a scripted provider that answers each model request
  with one submit_review call, reviewing a saved Git candidate whose file app.txt exists. The
  progress of the run, the feedback of the next provider request and the recorded verdicts show
  whether a changes verdict whose cannot_repair reason is not in a blocking finding is refused.

  Scenario: A changes verdict whose reason is in no finding is refused
    Given review-cannot-repair-must-be-in-blocking-finding: the native review driver is built
    And review-cannot-repair-must-be-in-blocking-finding: the reviewer submits these verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "the protected fixture forbids the fix", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the output is wrong"}]}
      ]
      """
    When review-cannot-repair-must-be-in-blocking-finding: the native review of the saved candidate runs
    Then review-cannot-repair-must-be-in-blocking-finding: the run printed 1 verdict-not-accepted progress line
    And review-cannot-repair-must-be-in-blocking-finding: the provider received 2 requests
    And review-cannot-repair-must-be-in-blocking-finding: request 2 carried refusal feedback that mentions cannot_repair and a blocking finding
    And review-cannot-repair-must-be-in-blocking-finding: the number of recorded verdicts is 0

  Scenario: A changes verdict whose reason is quoted in a blocking message is accepted
    Given review-cannot-repair-must-be-in-blocking-finding: the native review driver is built
    And review-cannot-repair-must-be-in-blocking-finding: the reviewer submits these verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "the protected fixture forbids the fix", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "The protected fixture forbids the fix, so the output stays wrong"}]}
      ]
      """
    When review-cannot-repair-must-be-in-blocking-finding: the native review of the saved candidate runs
    Then review-cannot-repair-must-be-in-blocking-finding: the provider received 1 request
    And review-cannot-repair-must-be-in-blocking-finding: the run printed 0 verdict-not-accepted progress lines
    And review-cannot-repair-must-be-in-blocking-finding: the one recorded verdict is changes with the finding message "The protected fixture forbids the fix, so the output stays wrong"

  Scenario: A changes verdict whose reason is quoted only in a note finding is refused
    Given review-cannot-repair-must-be-in-blocking-finding: the native review driver is built
    And review-cannot-repair-must-be-in-blocking-finding: the reviewer submits these verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "the protected fixture forbids the fix", "findings": [
          {"path": "app.txt", "line": 1, "severity": "blocking", "message": "the output is wrong"},
          {"path": "app.txt", "line": 1, "severity": "note", "message": "Because the protected fixture forbids the fix, nothing was edited"}
        ]}
      ]
      """
    When review-cannot-repair-must-be-in-blocking-finding: the native review of the saved candidate runs
    Then review-cannot-repair-must-be-in-blocking-finding: the run printed 1 verdict-not-accepted progress line
    And review-cannot-repair-must-be-in-blocking-finding: request 2 carried refusal feedback that mentions cannot_repair and a blocking finding
    And review-cannot-repair-must-be-in-blocking-finding: the number of recorded verdicts is 0

  Scenario: A reviewer that fixes its refused verdict gets the second submission recorded
    Given review-cannot-repair-must-be-in-blocking-finding: the native review driver is built
    And review-cannot-repair-must-be-in-blocking-finding: the reviewer submits these verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "the protected fixture forbids the fix", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "the output is wrong"}]},
        {"verdict": "changes", "cannot_repair": "the protected fixture forbids the fix", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "The protected fixture forbids the fix, so the output stays wrong"}]}
      ]
      """
    When review-cannot-repair-must-be-in-blocking-finding: the native review of the saved candidate runs
    Then review-cannot-repair-must-be-in-blocking-finding: the run printed 1 verdict-not-accepted progress line
    And review-cannot-repair-must-be-in-blocking-finding: the provider received 2 requests
    And review-cannot-repair-must-be-in-blocking-finding: request 2 carried refusal feedback that mentions cannot_repair and a blocking finding
    And review-cannot-repair-must-be-in-blocking-finding: the one recorded verdict is changes with the finding message "The protected fixture forbids the fix, so the output stays wrong"

  Scenario: A reason with surrounding whitespace is compared trimmed
    Given review-cannot-repair-must-be-in-blocking-finding: the native review driver is built
    And review-cannot-repair-must-be-in-blocking-finding: the reviewer submits these verdicts in order:
      """
      [
        {"verdict": "changes", "cannot_repair": "  the protected fixture forbids the fix \t", "findings": [{"path": "app.txt", "line": 1, "severity": "blocking", "message": "The protected fixture forbids the fix, so the output stays wrong"}]}
      ]
      """
    When review-cannot-repair-must-be-in-blocking-finding: the native review of the saved candidate runs
    Then review-cannot-repair-must-be-in-blocking-finding: the provider received 1 request
    And review-cannot-repair-must-be-in-blocking-finding: the run printed 0 verdict-not-accepted progress lines
    And review-cannot-repair-must-be-in-blocking-finding: the one recorded verdict is changes with the finding message "The protected fixture forbids the fix, so the output stays wrong"
