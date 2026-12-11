Feature: kogen-review builds against the pinned kogen-loop and reads its provider input budget
  This feature inspects the repository's own files and runs its build, vet, format and consumes kogen-loop test commands.

  Scenario: kogen-loop is pinned
    Then review-kogen-loop-budget-upgrade-v2: go.mod and go.sum pin kogen-loop to "v0.0.0-20261210205114-01a8a3aa01e8"

  Scenario: The review ceiling comes from the provider package
    Then review-kogen-loop-budget-upgrade-v2: review/parts.go imports kogen-loop provider and sets reviewCeiling to provider.DefaultInputBudgetBytes
    And review-kogen-loop-budget-upgrade-v2: no Go file outside .kogen and features references tools.InputBudgetBytes

  Scenario: The kogen-loop consumes suite names the provider constant
    Then review-kogen-loop-budget-upgrade-v2: the consumes kogen-loop files reference provider.DefaultInputBudgetBytes instead of tools.InputBudgetBytes
    And review-kogen-loop-budget-upgrade-v2: existing intents and step files are untouched

  Scenario: The repository builds and its checks pass
    Then review-kogen-loop-budget-upgrade-v2: the compile check passes
    And review-kogen-loop-budget-upgrade-v2: the vet check passes
    And review-kogen-loop-budget-upgrade-v2: the format check passes
    And review-kogen-loop-budget-upgrade-v2: the consumes kogen-loop tests pass
