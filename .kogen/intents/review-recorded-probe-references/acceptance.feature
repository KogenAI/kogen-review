Feature: Cite the recorded Review probe, not a paraphrase

  Scenario: Deliver the verified repair using the original batch
    Given review-recorded-probe-references: a scripted native reviewer of a disposable cutoff filter
    When review-recorded-probe-references: Review repairs the filter, probes strict and zero cutoffs together, cites the two subcommands and resets context
    Then review-recorded-probe-references: the summaries are refused and the emitted reference approves both requirements without a rerun for delivery of the verified tree

  Scenario: Keep exact command citations and exact-tree delivery
    Given review-recorded-probe-references: a scripted native reviewer of a disposable cutoff filter
    Then review-recorded-probe-references: the same journey also works with the exact multi-line command

  Scenario: Reject a reference absent from this review
    When review-recorded-probe-references: the reviewer cites an "unknown" reference
    Then review-recorded-probe-references: the submission is refused as "unknown" without delivery

  Scenario: Reject a reference to an unsuccessful batch
    When review-recorded-probe-references: the reviewer cites a "failed" reference
    Then review-recorded-probe-references: the submission is refused as "exit status 7" without delivery

  Scenario: Reject a reference from before a reviewer edit
    When review-recorded-probe-references: the reviewer cites a "stale" reference
    Then review-recorded-probe-references: the submission is refused as "different tree" without delivery

  Scenario: Reject a reference that does not exercise the candidate
    When review-recorded-probe-references: the reviewer cites an "unrelated" reference
    Then review-recorded-probe-references: the submission is refused as "no candidate path" without delivery
