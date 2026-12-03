Feature: Restore Review progress and repair-first stops
  This feature replays the pinned-source event pattern (a Browser-style 368-part pinned diff whose parts are delivered over several working windows) and the saved evidence-only stop of a native Review without a model. Signed parent 117fd2f delivers 368 of 368; 9c4bb57 stops at 211 delivered with rejected_verdict_exhausted.

  Scenario: Finish all 368 pinned parts across resets and resume
    When review-preserve-progress-with-repair-first: the native reviewer runs the pinned-source replay
    Then review-preserve-progress-with-repair-first: the observed rows include:
      """
      [{"n":368,"stall":false,"error":"","covered":368,"refused":true,"continued":true,"resets":9,"verdict":"approve","exact":true,"invalid":""}]
      """

  Scenario: Deliver two fitting groups without a request per part
    When review-preserve-progress-with-repair-first: the native reviewer runs the pinned-source replay
    Then review-preserve-progress-with-repair-first: the observed rows include:
      """
      [{"n":2,"stall":false,"error":"","covered":2,"verdict":"approve","exact":true,"post":2},{"n":8,"stall":false,"error":"","covered":8,"verdict":"approve","exact":true,"post":2}]
      """

  Scenario: Refuse a response that reads nothing
    When review-preserve-progress-with-repair-first: the native reviewer runs the pinned-source replay
    Then review-preserve-progress-with-repair-first: the observed rows include:
      """
      [{"n":8,"stall":true,"covered":0,"error":"candidate/review_invalid","invalid":"no_tool_reminder_exhausted","verdict":"","exact":false,"post":2}]
      """

  Scenario: A reopened evidence-only stop gets one focused check
    When review-preserve-progress-with-repair-first: the native reviewer reopens saved evidence-only stops
    Then review-preserve-progress-with-repair-first: the reopened case "reopen-once" has the requests "open, restricted", the verdict "approve" and the stop "none"
    And review-preserve-progress-with-repair-first: the reopened case "first-resume" has the requests "open", the verdict "changes" and the stop "candidate/review_blocked"

  Scenario: A repeated resume cannot repeat the check
    When review-preserve-progress-with-repair-first: the native reviewer reopens saved evidence-only stops
    Then review-preserve-progress-with-repair-first: the reopened case "repeat-resume" has the requests "restricted", the verdict "changes" and the stop "candidate/review_blocked"

  Scenario: A bound boundary reason stops and a bare one does not
    When review-preserve-progress-with-repair-first: the native reviewer reopens saved evidence-only stops
    Then review-preserve-progress-with-repair-first: the reopened case "boundary" has the requests "open, open", the verdict "changes" and the stop "candidate/review_blocked"
    And review-preserve-progress-with-repair-first: the reopened case "boundary" records the boundary reason "app.txt is protected by the approved baseline"
