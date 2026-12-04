Feature: Require rendered proof of approved UI copy
  This feature exercises Review's verdict on a saved candidate with a scripted reviewer and green verification evidence.

  Background:
    Given require-rendered-proof-of-approved-ui-copy: a saved candidate with a passing acceptance scenario and an approved locked copy obligation

  Scenario: Rendered copy satisfies the obligation
    When require-rendered-proof-of-approved-ui-copy: the reviewer submits exact rendered facts and an ordinary evidence row
    Then require-rendered-proof-of-approved-ui-copy: Review approves on the saved tree and retains the submitted evidence rows

  Scenario: Generic green does not
    When require-rendered-proof-of-approved-ui-copy: the reviewer submits only passing acceptance or incomplete or misplaced rendered facts
    Then require-rendered-proof-of-approved-ui-copy: Review refuses every attempt with guidance for rendered evidence naming the obligation

  Scenario: Omitted row refused
    When require-rendered-proof-of-approved-ui-copy: the reviewer submits approval without a row for the locked obligation
    Then require-rendered-proof-of-approved-ui-copy: Review refuses every attempt with guidance for a missing row naming the obligation

  Scenario: One-character difference refused
    When require-rendered-proof-of-approved-ui-copy: the reviewer submits rendered facts with a one-character visible copy difference
    Then require-rendered-proof-of-approved-ui-copy: Review refuses every attempt with guidance for rendered evidence naming the obligation

  Scenario: Ordinary review unchanged
    Given require-rendered-proof-of-approved-ui-copy: the approved Intent has no locked copy declaration
    When require-rendered-proof-of-approved-ui-copy: the reviewer submits the same passing acceptance row without rendered facts
    Then require-rendered-proof-of-approved-ui-copy: Review approves on the saved tree and retains the submitted evidence rows
