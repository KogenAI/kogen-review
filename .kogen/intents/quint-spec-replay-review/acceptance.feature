Feature: Quint model replay of Review's maintained behavior

  This feature checks that Review keeps a maintained Quint model, a required-path inventory and a native Go replay driver, and that the replay evidence rejects omitted paths and wrong results.

  Scenario: The maintained model, path inventory and native driver exist
    Given quint-spec-replay-review: the checkout under test
    Then quint-spec-replay-review: the maintained model, path inventory and native replay driver all exist, with every missing type reported together

  Scenario: The maintained replay executes every declared path against the candidate
    Given quint-spec-replay-review: the checkout under test
    Then quint-spec-replay-review: the maintained replay passes on the candidate, executes every declared required path and retains source, tool and trace identities that match

  Scenario: A matching replay is accepted with its identities recorded
    Given quint-spec-replay-review: a "positive" fixture root seeded with the native replay driver, a uniquely named Quint model and its generated trace
    Then quint-spec-replay-review: the replay executes every required path, every observed result matches the model and the candidate, tool and trace identities are recorded

  Scenario: An omitted required path is rejected for its own cause
    Given quint-spec-replay-review: a "omitted-path" fixture root seeded with the native replay driver, a uniquely named Quint model and its generated trace
    Then quint-spec-replay-review: the acceptance assertion rejects the replay for a missing required path although the Go test exited zero and no result mismatched

  Scenario: A wrong replay result is rejected for its own cause
    Given quint-spec-replay-review: a "wrong-result" fixture root seeded with the native replay driver, a uniquely named Quint model and its generated trace
    Then quint-spec-replay-review: the acceptance assertion rejects the replay for a result mismatch although the Go test exited zero and no required path is missing
