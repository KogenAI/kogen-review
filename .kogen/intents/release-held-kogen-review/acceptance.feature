Feature: kogen-review builds with the kogen-loop of the release and with the newest kogen-loop
  This feature inspects the repository's non-test sources, probes a scratch copy of the working tree and runs the repository's own build, vet, format and consumes kogen-loop test commands.

  Scenario: The review sources do not use the constant the release's kogen-loop lacks
    Then release-held-kogen-review: no non-test Go source references provider.DefaultInputBudgetBytes

  Scenario: The external review ceiling stays the fixed consumer ceiling
    Then release-held-kogen-review: the external review ceiling is 524288 bytes
    And release-held-kogen-review: the compile check passes
    And release-held-kogen-review: the vet check passes
    And release-held-kogen-review: the format check passes
    And release-held-kogen-review: the consumes kogen-loop tests pass
