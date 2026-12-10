Feature: Review reads the knowledge file for its phase

  This feature runs scripted native reviews with a fake provider through the contract suite's
  scripted Env and a real temporary Git candidate, and runs the project's make check. No model
  is called.

  Background:
    Given kogen-review-reads-principles: the approved Intent reads:
      """
      # Principles fixture intent

      Keep the greeting polite.
      """

  Scenario: Knowledge reaches the model
    When kogen-review-reads-principles: Review runs with a fake provider on a repository whose knowledge folder holds these files:
      | file      | text                                                                                                      |
      | review.md | Review principle: a breach is sent back.\nSecond line of the review knowledge.\n\nLast paragraph, kept whole.\n |
    Then kogen-review-reads-principles: the review completes with the verdict "approve"
    And kogen-review-reads-principles: the provider input puts a heading naming the knowledge for the Review phase before the full text of "review.md"
    And kogen-review-reads-principles: the provider input contains the full text of "review.md"
    And kogen-review-reads-principles: the provider input contains the Intent

  Scenario: No file present
    When kogen-review-reads-principles: Review runs with a fake provider on a repository without a knowledge folder
    Then kogen-review-reads-principles: the review completes with the verdict "approve"
    And kogen-review-reads-principles: the provider input contains no knowledge heading
    And kogen-review-reads-principles: the provider input contains the Intent

  Scenario: Only the Review file is read
    When kogen-review-reads-principles: Review runs with a fake provider on a repository whose knowledge folder holds these files:
      | file      | text                                                    |
      | review.md | Review principle: a breach is sent back.\nKept whole.\n |
      | shape.md  | SHAPE-ONLY-MARKER: the shape phase's knowledge.\n       |
      | build.md  | BUILD-ONLY-MARKER: the build phase's knowledge.\n       |
    Then kogen-review-reads-principles: the review completes with the verdict "approve"
    And kogen-review-reads-principles: the provider input contains the full text of "review.md"
    And kogen-review-reads-principles: the provider input does not contain the text of "shape.md"
    And kogen-review-reads-principles: the provider input does not contain the text of "build.md"

  Scenario: The project checks run clean
    When kogen-review-reads-principles: make check is run in the repository
    Then kogen-review-reads-principles: make check exits zero
    And kogen-review-reads-principles: make check prints no failing check
    And kogen-review-reads-principles: the Go tests for the knowledge files all pass and name review.md, shape.md and build.md
