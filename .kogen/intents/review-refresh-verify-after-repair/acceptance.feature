Feature: A reviewer that repaired its candidate can ask once for a fresh native verification
  The scripted native reviewer reviews a saved room-history candidate whose approved requirement is
  "Direct room history lists the entry". The candidate's tree A is green, with that acceptance scenario
  passed on A. The reviewer repairs in scope to the tree B, runs a focused probe that does not attest
  the acceptance, and may ask once, with the typed submit_review argument refresh_verification, for
  Kogen to verify exactly B. No model is called and no Build or second review is started: one review
  runs over a fixture Env that counts every Env.Verify call. A scripted answer that the review never
  asks for stays unused.

  Scenario: A repaired candidate with only stale acceptance gets one fresh verification and then its exact approval
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "acceptance", "ref": "Direct room history lists the entry", "met": true}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 3 model requests
    And review-refresh-verify-after-repair: the tool result of request 3 contains "refresh_verification: verified tree $CURRENT_TREE: green"
    And review-refresh-verify-after-repair: the tool result of request 3 contains "acceptance: passed (1 scenarios)"
    And review-refresh-verify-after-repair: the tool result of request 3 does not contain "$CANDIDATE_TREE"
    And review-refresh-verify-after-repair: Env.Verify measured exactly the checkout's final tree
    And review-refresh-verify-after-repair: the review ends with the verdict "approve" and the stop "none"
    And review-refresh-verify-after-repair: the approved tree is the checkout's final tree

  Scenario: A real changes verdict is not a refresh request and still blocks
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}], "refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 3 model requests
    And review-refresh-verify-after-repair: the tool result of request 3 contains "refresh_verification refused: it is a request, not a verdict"
    And review-refresh-verify-after-repair: Env.Verify was asked 0 times
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: A candidate that changed outside the reviewer's tools before the request is refused
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the file "extra.txt" appears with the text "unseen" before request 2
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 3 model requests
    And review-refresh-verify-after-repair: the tool result of request 3 contains "refresh_verification refused: "
    And review-refresh-verify-after-repair: the tool result of request 3 contains "the candidate changed after its contents were delivered to you"
    And review-refresh-verify-after-repair: the tool result of request 3 contains "extra.txt"
    And review-refresh-verify-after-repair: Env.Verify was asked 0 times
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: A candidate that changes while it is verified is reported with its measured results and is not adopted
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the file "extra.txt" appears with the text "unseen" while the first verification runs
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 3 model requests
    And review-refresh-verify-after-repair: the tool result of request 3 contains "refresh_verification: the candidate changed while it was verified"
    And review-refresh-verify-after-repair: the tool result of request 3 contains "extra.txt"
    And review-refresh-verify-after-repair: the tool result of request 3 contains "acceptance: passed (1 scenarios)"
    And review-refresh-verify-after-repair: Env.Verify was asked 1 times
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: A protected edit stops the review before any fresh verification
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "protected.txt", "content": "changed\n"}}, {"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 2 model requests
    And review-refresh-verify-after-repair: Env.Verify was asked 0 times
    And review-refresh-verify-after-repair: the review ends with the verdict "error" and the stop "candidate/baseline_changed"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: A red fresh verification returns its diagnostics and an approval of that tree is verified again and not approved
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the fresh verification is "red"
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": true}]}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 4 model requests
    And review-refresh-verify-after-repair: the tool result of request 3 contains "refresh_verification: verified tree $CURRENT_TREE: not green"
    And review-refresh-verify-after-repair: Env.Verify was asked 2 times
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: An unavailable fresh verification stops the review without an approval
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the fresh verification is "unavailable"
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 2 model requests
    And review-refresh-verify-after-repair: Env.Verify was asked 1 times
    And review-refresh-verify-after-repair: the review ends with the verdict "error" and the stop "candidate/verification_unavailable"
    And review-refresh-verify-after-repair: no tree is approved

  Scenario: A second refresh request in the same review does not run the gate again
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "write_file", "args": {"path": "history.sh", "content": "echo second-repair\n"}}, {"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 4 model requests
    And review-refresh-verify-after-repair: the tool result of request 4 contains "refresh_verification refused: this review already used its one fresh verification"
    And review-refresh-verify-after-repair: Env.Verify was asked 1 times
    And review-refresh-verify-after-repair: Env.Verify never measured the checkout's final tree
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"

  Scenario: A second refresh request after the checkpoint resumes does not run the gate again
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "write_file", "args": {"path": "history.sh", "content": "echo second-repair\n"}}, {"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "history.sh", "line": 1, "severity": "blocking", "message": "Direct room history lists the entry: the repaired history.sh still omits it"}], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": false}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate, is interrupted before request 3 and resumes from its checkpoint
    Then review-refresh-verify-after-repair: the review made 4 model requests
    And review-refresh-verify-after-repair: the tool result of request 4 contains "refresh_verification refused: this review already used its one fresh verification"
    And review-refresh-verify-after-repair: Env.Verify was asked 1 times
    And review-refresh-verify-after-repair: Env.Verify never measured the checkout's final tree
    And review-refresh-verify-after-repair: the review ends with the verdict "changes" and the stop "candidate/review_blocked"

  Scenario: A refresh request on an unchanged green candidate is refused and runs nothing
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "shell", "args": {"command": "sh history.sh"}}, {"name": "submit_review", "args": {"refresh_verification": true}}],
       [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "acceptance", "ref": "Direct room history lists the entry", "met": true}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 2 model requests
    And review-refresh-verify-after-repair: the tool result of request 2 contains "refresh_verification refused: the current tree is the latest green tree"
    And review-refresh-verify-after-repair: Env.Verify was asked 0 times
    And review-refresh-verify-after-repair: the review ends with the verdict "approve" and the stop "none"
    And review-refresh-verify-after-repair: the approved tree is the saved candidate's tree

  Scenario: An unchanged green candidate keeps its ordinary approval
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "acceptance", "ref": "Direct room history lists the entry", "met": true}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 2 model requests
    And review-refresh-verify-after-repair: Env.Verify was asked 0 times
    And review-refresh-verify-after-repair: the review ends with the verdict "approve" and the stop "none"
    And review-refresh-verify-after-repair: the approved tree is the saved candidate's tree

  Scenario: An in-scope reviewer edit approved with focused proof is verified once by the ordinary path
    Given review-refresh-verify-after-repair: a saved room-history candidate
    And review-refresh-verify-after-repair: the scripted reviewer answers in order:
      """
      [[{"name": "write_file", "args": {"path": "history.sh", "content": "echo repaired-history\n"}}, {"name": "shell", "args": {"command": "sh history.sh"}}],
       [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "Direct room history lists the entry", "evidence": "probe", "ref": "sh history.sh", "met": true}]}}]]
      """
    When review-refresh-verify-after-repair: the review driver reviews the candidate
    Then review-refresh-verify-after-repair: the review made 2 model requests
    And review-refresh-verify-after-repair: Env.Verify measured exactly the checkout's final tree
    And review-refresh-verify-after-repair: the review ends with the verdict "approve" and the stop "none"
    And review-refresh-verify-after-repair: the approved tree is the checkout's final tree
