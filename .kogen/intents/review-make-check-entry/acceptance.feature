Feature: One make check entry point
  This feature covers the Makefile `check` target and the README sentence that names it.

  Scenario: `make check` runs the listed checks in order
    Given review-make-check-entry: the repository root
    When review-make-check-entry: make -n check is run in the repository root
    Then review-make-check-entry: it prints exactly these commands in order:
      """
      test -z "$(gofmt -l .)"
      go build ./...
      go vet ./...
      GOFLAGS=-trimpath go test ./...
      """
    When review-make-check-entry: make -n check is run in a scratch copy that already has a file named check
    Then review-make-check-entry: it prints exactly these commands in order:
      """
      test -z "$(gofmt -l .)"
      go build ./...
      go vet ./...
      GOFLAGS=-trimpath go test ./...
      """
    When review-make-check-entry: make check is run in a scratch copy with passing tools
    Then review-make-check-entry: it exits 0 after running exactly these tool commands in order:
      """
      gofmt -l .
      go build ./...
      go vet ./...
      go test ./... GOFLAGS=-trimpath
      """

  Scenario: It stops at the first failure
    Given review-make-check-entry: the repository root
    When review-make-check-entry: make check is run in a scratch copy where the gofmt check fails
    Then review-make-check-entry: make exits non-zero after running only these tool commands:
      """
      gofmt -l .
      """
    When review-make-check-entry: make check is run in a scratch copy where go vet fails
    Then review-make-check-entry: make exits non-zero after running only these tool commands:
      """
      gofmt -l .
      go build ./...
      go vet ./...
      """

  Scenario: The README names it
    Given review-make-check-entry: the repository root
    When review-make-check-entry: README.md is read
    Then review-make-check-entry: it tells the reader to run `make check` before finishing a change

  Scenario: Nothing else changes
    Given review-make-check-entry: the repository root
    When review-make-check-entry: .kogen/project.yaml is read
    Then review-make-check-entry: its SHA-256 is "5f4240670f46fa1b97fe56053f83183748783decaaf648ddb58562e34e5af0ba"
