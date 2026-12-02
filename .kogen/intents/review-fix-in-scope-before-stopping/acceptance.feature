Feature: Fix in-scope findings during native Review
  A green candidate can still have concrete defects. The reviewer, not a new builder, owns the repair.

  Scenario: Repair floating links and incomplete pagination on one Brand Identity candidate
    When review-fix-in-scope-before-stopping: the native reviewer examines the "repair" candidate past twelve working requests
    Then review-fix-in-scope-before-stopping: a findings-only changes submission is followed by a checked repair and an approval of the newly verified tree
    And review-fix-in-scope-before-stopping: the native commit lands exactly that tree on the original start

  Scenario: Preserve the presentation candidate when its catalog is out of scope
    When review-fix-in-scope-before-stopping: the native reviewer examines the "scope" candidate past twelve working requests
    Then review-fix-in-scope-before-stopping: Review stops resumably on the unchanged candidate with blocker "Page 3 is absent from catalog.txt; the approved Intent permits presentation edits only, not catalog changes."

  Scenario: Preserve the protected Brand Identity page
    When review-fix-in-scope-before-stopping: the native reviewer examines the "protected" candidate past twelve working requests
    Then review-fix-in-scope-before-stopping: Review stops resumably on the unchanged candidate with blocker "The required link correction is in identity.html, which is in the approved protected baseline."

  Scenario: Repeated diagnosis without progress spends the existing allowance
    When review-fix-in-scope-before-stopping: the native reviewer examines the "stall" candidate past twelve working requests
    Then review-fix-in-scope-before-stopping: the "stall" stop preserves its reason and checkout and the saved review can finish a repair

  Scenario: A provider error is not a candidate finding
    When review-fix-in-scope-before-stopping: the native reviewer examines the "provider" candidate past twelve working requests
    Then review-fix-in-scope-before-stopping: the "provider" stop preserves its reason and checkout and the saved review can finish a repair
