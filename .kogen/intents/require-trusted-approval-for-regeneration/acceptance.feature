Feature: A regeneration command needs approval from outside the candidate tree
  This feature reviews a saved Git candidate through review.NewExternal in parts. The candidate has
  a large generated file whose header names a regeneration command. The command is the same in
  every case and is also listed in the candidate's own .kogen/project.yaml. The last scenario runs
  the configured checks of the project.

  Scenario: Unapproved command
    Then require-trusted-approval-for-regeneration: a generated file whose regeneration command only its own header and the candidate tree name is never launched and its full text stays in the review
    And require-trusted-approval-for-regeneration: the same command listed among the configured commands of the project is launched and its file is summarised

  Scenario: Existing checks
    Given require-trusted-approval-for-regeneration: the checks of .kogen/project.yaml are format, compile, vet and go-test
    Then require-trusted-approval-for-regeneration: the format, compile and vet checks pass
    And require-trusted-approval-for-regeneration: the go-test check passes for the review package
