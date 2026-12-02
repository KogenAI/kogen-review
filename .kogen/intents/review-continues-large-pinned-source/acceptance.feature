Feature: Keep native Review moving through large pinned changes
  This replays the event pattern, not a transcript: Studio Browser UI retirement Build 92f97567 passed Verify on 7efb3fce1f2eaef1978bd0a61f063b63371a96b0. Review twice stopped review_invalid (rejected_verdict_exhausted, 196 and 181 of 368 parts unread), with 37 model requests, 60 read_file calls and nine resets. Installed releases 57140989 and 0921de01 already pin ef39f4fce152. The retained review_only checkpoint is a release replay, not a credential or fixture dependency.

  Background:
    When review-continues-large-pinned-source: the native reviewer runs the pinned-source replay

  Scenario: Finish a grouped review across windows and native continuation
    Then review-continues-large-pinned-source: the observed replay rows include:
      """
      [{"n":368,"stall":false,"error":"","covered":368,"refused":true,"continued":true,"resets":9,"verdict":"approve","exact":true,"invalid":""}]
      """

  Scenario: Deliver two differently sized fitting groups without a request per part
    Then review-continues-large-pinned-source: the observed replay rows include:
      """
      [{"n":2,"stall":false,"error":"","covered":2,"verdict":"approve","exact":true,"maxPost":2},{"n":8,"stall":false,"error":"","covered":8,"verdict":"approve","exact":true,"maxPost":2}]
      """

  Scenario: Refuse a repeated response that reads nothing
    Then review-continues-large-pinned-source: the observed replay rows include:
      """
      [{"n":8,"stall":true,"covered":0,"error":"candidate/review_invalid","invalid":"no_tool_reminder_exhausted","verdict":"","exact":false,"maxPost":2}]
      """
