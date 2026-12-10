Feature: Reuse the reviewed tree archive for regeneration
  This feature prepares one unchanged archive per reviewed tree and extracts a
  private workspace for each distinct approved generator command.

  Scenario: Shared archive
    Given reuse-the-reviewed-tree-archive: reviewed-tree fixtures with 2 and 10 distinct approved generators
    When reuse-the-reviewed-tree-archive: regeneration runs for each reviewed tree
    Then reuse-the-reviewed-tree-archive: each tree is exported exactly 1 time and every generator receives unchanged checkout files

  Scenario: Private workspaces
    Given reuse-the-reviewed-tree-archive: a reviewed-tree fixture with 2 distinct approved generators
    When reuse-the-reviewed-tree-archive: regeneration runs for each reviewed tree
    Then reuse-the-reviewed-tree-archive: every workspace reports the scratch-only file as "absent"

  Scenario: Existing checks
    Given reuse-the-reviewed-tree-archive: the project configured checks
    When reuse-the-reviewed-tree-archive: configured check "format" runs
    And reuse-the-reviewed-tree-archive: configured check "compile" runs
    And reuse-the-reviewed-tree-archive: configured check "vet" runs
    And reuse-the-reviewed-tree-archive: configured check "go-test" runs
    Then reuse-the-reviewed-tree-archive: all configured checks pass
