Feature: Require actual generated output
  This feature prevents inherited scratch-copy bytes from masquerading as generator output.

  Scenario: A generator command that exits successfully without writing any output
    Given require-actual-generated-output: a large generated candidate whose approved command "exits successfully without writing any output"
    When require-actual-generated-output: the review regenerates the candidate in a scratch copy
    Then require-actual-generated-output: the review keeps the full candidate contents rather than a digest

  Scenario: A generator command that writes exactly the candidate's bytes to the file's path
    Given require-actual-generated-output: a large generated candidate whose approved command "writes exactly the candidate's bytes to the file's path"
    When require-actual-generated-output: the review regenerates the candidate in a scratch copy
    Then require-actual-generated-output: the review replaces the candidate contents with the digest

  Scenario: A generator command that writes the file with different bytes
    Given require-actual-generated-output: a large generated candidate whose approved command "writes the file with different bytes"
    When require-actual-generated-output: the review regenerates the candidate in a scratch copy
    Then require-actual-generated-output: the review keeps the full candidate contents and flags the mismatch against the regenerated digest
