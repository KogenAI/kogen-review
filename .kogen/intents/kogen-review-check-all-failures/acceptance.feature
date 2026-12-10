Feature: make check reports every failing check in one run

  This feature runs the check runner and the real make check and observes the combined output and exit status.

  Scenario: All pass
    When kogen-review-check-all-failures: I run make check in the repository
    Then kogen-review-check-all-failures: the run exits zero
    And kogen-review-check-all-failures: the output ends with this summary block:
      """
      check summary:
      PASS test -z "$(gofmt -l .)"
      PASS go build ./...
      PASS go vet ./...
      PASS GOFLAGS=-trimpath go test ./...
      """

  Scenario: Two failures shown together
    When kogen-review-check-all-failures: I run the runner on this temporary command list:
      """
      echo first-ok
      echo err-alpha >&2; exit 3
      echo second-ok
      echo out-beta; exit 4
      """
    Then kogen-review-check-all-failures: the run exits non-zero
    And kogen-review-check-all-failures: each failed command's output is printed under its == FAIL line above the summary:
      | command                    | output    |
      | echo err-alpha >&2; exit 3 | err-alpha |
      | echo out-beta; exit 4      | out-beta  |
    And kogen-review-check-all-failures: the output ends with this summary block:
      """
      check summary:
      PASS echo first-ok
      FAIL echo err-alpha >&2; exit 3
      PASS echo second-ok
      FAIL echo out-beta; exit 4
      """

  Scenario: Later commands still run
    When kogen-review-check-all-failures: I run the runner on this temporary command list:
      """
      exit 7
      touch ran-second
      echo ran-third
      """
    Then kogen-review-check-all-failures: the run exits non-zero
    And kogen-review-check-all-failures: the output ends with this summary block:
      """
      check summary:
      FAIL exit 7
      PASS touch ran-second
      PASS echo ran-third
      """
    And kogen-review-check-all-failures: the temporary directory contains the file "ran-second"
