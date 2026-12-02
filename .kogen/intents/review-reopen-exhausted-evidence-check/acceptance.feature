Feature: A reopened evidence-only review gets one focused check
  A native review that stopped on a changes verdict only because a requirement had no evidence,
  after its working budget was spent, is resumed explicitly. The scripted reviewer reviews a
  saved grant candidate against the approved requirement
  "A grant needs both a name and a key: omitting either is refused and writes nothing".
  The candidate's grant.sh refuses a grant that omits its name or its key. A request is
  restricted when it has to answer with a verdict, and open when the reviewer may still run a
  shell check first.

  Scenario: The reopened review gets one focused check and then gives its evidence-checked verdict
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on the unverified requirement after 14 requests
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      [[{"name": "shell", "args": {"command": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; a=$?; GRANTS=$d sh grant.sh add n1 ''; b=$?; test $a -eq 2 && test $b -eq 2 && test ! -e $d/ledger && printf 'both omissions refused'"}}], [{"name": "submit_review", "args": {"verdict": "approve", "findings": [], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; a=$?; GRANTS=$d sh grant.sh add n1 ''; b=$?; test $a -eq 2 && test $b -eq 2 && test ! -e $d/ledger && printf 'both omissions refused'", "met": true}]}}]]
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 1 time
    Then review-reopen-exhausted-evidence-check: the saved review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: the requests of the saved review are restricted as "open, open, open, open, open, open, open, open, open, open, open, open, restricted, restricted"
    And review-reopen-exhausted-evidence-check: the saved review state after the saved review keeps 14 requests, 0 rejected verdicts, 12 shell calls and the usage 140 input and 28 output tokens
    And review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "open, restricted"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "approve" and the stop "none"
    And review-reopen-exhausted-evidence-check: the review record of resume 1 keeps the requirements:
      """
      [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; a=$?; GRANTS=$d sh grant.sh add n1 ''; b=$?; test $a -eq 2 && test $b -eq 2 && test ! -e $d/ledger && printf 'both omissions refused'", "met": true}]
      """
    And review-reopen-exhausted-evidence-check: resume 1 reports no unverified requirement
    And review-reopen-exhausted-evidence-check: the saved review state after resume 1 keeps 16 requests, 0 rejected verdicts, 13 shell calls and the usage 160 input and 32 output tokens
    And review-reopen-exhausted-evidence-check: the checkout's files are still the saved candidate's

  Scenario: A granted check that shows a defect stays a blocking finding
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on the unverified requirement after 14 requests
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      [[{"name": "shell", "args": {"command": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger"}}], [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: the check shows no ledger after an omitted name"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger", "met": false}]}}]]
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 1 time
    Then review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "open, restricted"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: the review record of resume 1 keeps the requirements:
      """
      [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger", "met": false}]
      """
    And review-reopen-exhausted-evidence-check: resume 1 reports no unverified requirement
    And review-reopen-exhausted-evidence-check: the saved review state after resume 1 keeps 16 requests, 0 rejected verdicts, 13 shell calls and the usage 160 input and 32 output tokens

  Scenario: A second resume of the same saved review cannot launch the check again
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on the unverified requirement after 14 requests
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      [[{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: no evidence shows that omitting the name, or omitting the key, is refused"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "none", "ref": "", "met": false}]}}]]
      """
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 2:
      """
      [[{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: no evidence shows that omitting the name, or omitting the key, is refused"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "none", "ref": "", "met": false}]}}]]
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 2 times
    Then review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "open"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: the requests of resume 2 are restricted as "restricted"
    And review-reopen-exhausted-evidence-check: resume 2 ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: resume 2 reports the requirement "A grant needs both a name and a key: omitting either is refused and writes nothing" unverified with the focused check "unavailable"
    And review-reopen-exhausted-evidence-check: the saved review state after resume 2 keeps 16 requests, 0 rejected verdicts, 12 shell calls and the usage 160 input and 32 output tokens

  Scenario: A real blocking finding gets no check room when it is reopened
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on a failing focused check after 13 requests
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      [[{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: the check shows no ledger after an omitted name"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger", "met": false}]}}]]
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 1 time
    Then review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "restricted"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: the review record of resume 1 keeps the requirements:
      """
      [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "probe", "ref": "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger", "met": false}]
      """
    And review-reopen-exhausted-evidence-check: resume 1 reports no unverified requirement
    And review-reopen-exhausted-evidence-check: the saved review state after resume 1 keeps 14 requests, 0 rejected verdicts, 12 shell calls and the usage 140 input and 28 output tokens

  Scenario: A refused verification stops the resume before any request
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on the unverified requirement after 14 requests
    And review-reopen-exhausted-evidence-check: verification is refused when the review resumes
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      []
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 1 time
    Then review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "none"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "error" and the stop "verification/refused"
    And review-reopen-exhausted-evidence-check: the saved review state after resume 1 keeps 14 requests, 0 rejected verdicts, 12 shell calls and the usage 140 input and 28 output tokens

  Scenario: A candidate changed after the review stopped gets no check room
    Given review-reopen-exhausted-evidence-check: a saved grant candidate
    And review-reopen-exhausted-evidence-check: the saved review stopped on the unverified requirement after 14 requests
    And review-reopen-exhausted-evidence-check: the checkout will gain the file "notes.txt" before the first resume
    And review-reopen-exhausted-evidence-check: the scripted reviewer answers resume 1:
      """
      [[{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: no evidence shows that omitting the name, or omitting the key, is refused"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "none", "ref": "", "met": false}]}}], [{"name": "submit_review", "args": {"verdict": "changes", "findings": [{"path": "grant.sh", "line": 3, "severity": "blocking", "message": "A grant needs both a name and a key: omitting either is refused and writes nothing: no evidence shows that omitting the name, or omitting the key, is refused"}], "requirements": [{"requirement": "A grant needs both a name and a key: omitting either is refused and writes nothing", "evidence": "none", "ref": "", "met": false}]}}]]
      """
    When review-reopen-exhausted-evidence-check: the review driver reviews until its saved verdict and resumes it 1 time
    Then review-reopen-exhausted-evidence-check: the requests of resume 1 are restricted as "restricted, restricted"
    And review-reopen-exhausted-evidence-check: resume 1 ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-reopen-exhausted-evidence-check: the saved review state after resume 1 keeps 16 requests, 0 rejected verdicts, 12 shell calls and the usage 160 input and 32 output tokens
