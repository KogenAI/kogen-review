Feature: Review probes keep the candidate tree

  This feature runs the real Review code over a scripted, model-free reviewer with real shell calls and checks that temporary probe inputs stay outside the candidate tree and that only evidence from the exact reviewed tree supports an approval.

  Scenario: A probe that uses scratch inputs leaves the candidate tree unchanged
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "scratch" journey runs
    Then review-probes-keep-candidate-tree: the candidate tree and its tracked files are unchanged, the probe is recorded against the reviewed tree and the approval is accepted

  Scenario: A tracked edit followed by a restore cannot approve from stale proof
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "restore" journey runs
    Then review-probes-keep-candidate-tree: the approval that cites evidence captured while a tracked file was temporarily changed is refused naming both trees and the review approves only after evidence from the reviewed tree

  Scenario: A legitimate tracked repair is reverified and approved
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "repair" journey runs
    Then review-probes-keep-candidate-tree: the tracked repair is approved only after the changed tree was reverified and the probe is recorded against that tree

  Scenario: A read-only probe keeps its behavior
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "readonly" journey runs
    Then review-probes-keep-candidate-tree: the read-only probe is recorded against the unchanged tree and the approval is accepted without a repair

  Scenario: An actual blocking finding keeps its behavior
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "blocking" journey runs
    Then review-probes-keep-candidate-tree: the blocking finding ends the review with the verdict changes and the finding kept

  Scenario: The external review task carries the same probe rule
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "external" journey runs
    Then review-probes-keep-candidate-tree: the task of the external review keeps temporary probe inputs outside the candidate tree and treats a needed tracked test change as a repair Kogen reverifies

  Scenario: The native reviewer is told to keep temporary probe inputs outside the candidate tree
    Given review-probes-keep-candidate-tree: the checkout under test
    When review-probes-keep-candidate-tree: a model-free review of the "scratch" journey runs
    Then review-probes-keep-candidate-tree: the instructions that review was given keep temporary probe inputs outside the candidate tree and treat a needed tracked test change as a repair Kogen reverifies
