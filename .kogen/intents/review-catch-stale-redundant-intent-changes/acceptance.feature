Feature: Review catches harmful stale and redundant changes
  This feature checks the reviewer's stale-and-redundant guidance and the existing Review tools and
  verdict path under a scripted reviewer over a small saved candidate. No model is called, so the
  scenarios show that the guidance reaches every reviewer entry and how Review behaves under the
  fixture, not how well a live model detects stale or redundant changes. The saved candidate
  charges ten percent tax in price.sh, as the approved Intent requires: "price.sh charges ten percent tax once on a price, and a negative price is refused with status 2".

  Background:
    Given review-catch-stale-redundant-intent-changes: the guidance phrases:
      | rewired |
      | made obsolete |
      | condition, input, observable assertion |
      | distinct failure |
      | remaining supported callers |
      | the stale assertion |
      | one meaningful assertion |
      | in-scope references |
      | focused proof |
      | unrelated pre-existing duplication |
      | uncertain hunch |
      | error-path coverage |
      | security checks |
      | producer/consumer |

  Scenario: The public reviewer instructions carry the guidance
    When review-catch-stale-redundant-intent-changes: the review driver reads the public reviewer policy
    Then review-catch-stale-redundant-intent-changes: the public reviewer instructions carry the guidance

  Scenario: The on-demand reviewer prompt carries the guidance
    When review-catch-stale-redundant-intent-changes: the review driver reads the public reviewer policy
    Then review-catch-stale-redundant-intent-changes: the on-demand reviewer prompt carries the guidance

  Scenario: The first request of a native review carries the guidance in its instructions
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with a compatibility test beside legacy code
    And review-catch-stale-redundant-intent-changes: the scripted reviewer answers in order:
      """
      [[{"name":"shell","args":{"command":"sh tests.sh"}},{"name":"submit_review","args":{"verdict":"approve","findings":[],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh tests.sh","met":true}]}}]]
      """
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate
    Then review-catch-stale-redundant-intent-changes: the first request of the review carries the guidance in its instructions

  Scenario: The external review task sent as a whole carries the guidance
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with stale and redundant changes
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate with the external reviewer as a whole
    Then review-catch-stale-redundant-intent-changes: the external review task sent as a whole carries the guidance

  Scenario: The external review task sent in parts carries the guidance
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with stale and redundant changes
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate with the external reviewer in parts
    Then review-catch-stale-redundant-intent-changes: the external review task sent in parts carries the guidance

  Scenario: A copied test, a stale assertion and a superseded branch are repaired and the exact repaired tree is approved
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with stale and redundant changes
    And review-catch-stale-redundant-intent-changes: the scripted reviewer answers in order:
      """
[[{"name":"shell","args":{"command":"cat tests.sh price.sh checkout.sh"}}],
       [{"name":"write_file","args":{"path":"tests.sh","content":"fail() { echo FAIL: $1 >&2; exit 1; }\n[ $(sh price.sh 100) = 110 ] || fail adds-ten-percent\nsh price.sh -5 2>/dev/null; [ $? -eq 2 ] || fail refuses-negative\n[ $(sh checkout.sh 100) = 110 ] || fail checkout-total\n"}},{"name":"write_file","args":{"path":"price.sh","content":"# price.sh PRICE: prints PRICE plus ten percent tax; a negative price is refused with status 2.\ncase $1 in -*) echo negative price >&2; exit 2;; esac\necho $(( $1 + $1 / 10 ))\n"}},{"name":"write_file","args":{"path":"checkout.sh","content":"sh price.sh $1\n"}},{"name":"shell","args":{"command":"sh tests.sh"}},{"name":"submit_review","args":{"verdict":"approve","findings":[{"path":"tests.sh","line":3,"severity":"note","message":"The second test repeats the first with the same input 100 and the same assertion 110, so it catches no failure the first does not; one assertion is kept."},{"path":"tests.sh","line":5,"severity":"note","message":"The checkout assertion expects 108, the old eight percent total, and contradicts the approved ten percent tax; it now expects 110."},{"path":"tests.sh","line":6,"severity":"note","message":"The legacy-rate test passes only through the superseded TAX_MODE legacy branch that no supported caller needs once checkout.sh stops selecting it; it is removed with the branch."},{"path":"price.sh","line":3,"severity":"note","message":"The negative price check is repeated, which repeats its effect; one is kept."},{"path":"price.sh","line":5,"severity":"note","message":"The superseded legacy branch charges eight percent tax and contradicts the approved behavior."},{"path":"checkout.sh","line":1,"severity":"note","message":"checkout.sh still selects the superseded legacy branch, so a price of 100 totals 108 instead of 110."}],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh tests.sh","met":true}]}}]]
      """
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate
    Then review-catch-stale-redundant-intent-changes: the review made 2 model requests
    And review-catch-stale-redundant-intent-changes: the review ends with the verdict "approve" and the stop "none"
    And review-catch-stale-redundant-intent-changes: the review record keeps the findings:
      """
      [{"path":"tests.sh","line":3,"severity":"note","message":"The second test repeats the first with the same input 100 and the same assertion 110, so it catches no failure the first does not; one assertion is kept."},{"path":"tests.sh","line":5,"severity":"note","message":"The checkout assertion expects 108, the old eight percent total, and contradicts the approved ten percent tax; it now expects 110."},{"path":"tests.sh","line":6,"severity":"note","message":"The legacy-rate test passes only through the superseded TAX_MODE legacy branch that no supported caller needs once checkout.sh stops selecting it; it is removed with the branch."},{"path":"price.sh","line":3,"severity":"note","message":"The negative price check is repeated, which repeats its effect; one is kept."},{"path":"price.sh","line":5,"severity":"note","message":"The superseded legacy branch charges eight percent tax and contradicts the approved behavior."},{"path":"checkout.sh","line":1,"severity":"note","message":"checkout.sh still selects the superseded legacy branch, so a price of 100 totals 108 instead of 110."}]
      """
    And review-catch-stale-redundant-intent-changes: the checkout file "tests.sh" is:
      """
fail() { echo FAIL: $1 >&2; exit 1; }
[ $(sh price.sh 100) = 110 ] || fail adds-ten-percent
sh price.sh -5 2>/dev/null; [ $? -eq 2 ] || fail refuses-negative
[ $(sh checkout.sh 100) = 110 ] || fail checkout-total
      """
    And review-catch-stale-redundant-intent-changes: the checkout file "price.sh" is:
      """
# price.sh PRICE: prints PRICE plus ten percent tax; a negative price is refused with status 2.
case $1 in -*) echo negative price >&2; exit 2;; esac
echo $(( $1 + $1 / 10 ))
      """
    And review-catch-stale-redundant-intent-changes: the checkout file "checkout.sh" is:
      """
sh price.sh $1
      """
    And review-catch-stale-redundant-intent-changes: the checkout file "legacy.sh" is:
      """
# legacy.sh: unrelated code that predates this change
echo legacy
echo legacy
      """
    And review-catch-stale-redundant-intent-changes: the approved tree is the repaired tree that Kogen was asked to verify

  Scenario: An unrepaired contradiction is refused as an approval and ends as a blocking finding
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with stale and redundant changes
    And review-catch-stale-redundant-intent-changes: the scripted reviewer answers in order:
      """
[[{"name":"shell","args":{"command":"sh tests.sh"}},{"name":"submit_review","args":{"verdict":"approve","findings":[],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh tests.sh","met":false}]}}],
       [{"name":"submit_review","args":{"verdict":"changes","findings":[{"path":"checkout.sh","line":1,"severity":"blocking","message":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2: checkout.sh still selects the superseded legacy branch, so a price of 100 totals 108, not 110"}],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh tests.sh","met":false}]}}]]
      """
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate
    Then review-catch-stale-redundant-intent-changes: the last input of request 2 starts with "invalid verdict:"
    And review-catch-stale-redundant-intent-changes: the review made 2 model requests
    And review-catch-stale-redundant-intent-changes: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-catch-stale-redundant-intent-changes: the review record keeps the findings:
      """
      [{"path":"checkout.sh","line":1,"severity":"blocking","message":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2: checkout.sh still selects the superseded legacy branch, so a price of 100 totals 108, not 110"}]
      """
    And review-catch-stale-redundant-intent-changes: the checkout's files are still the saved candidate's

  Scenario: A protected file with a stale assertion is reported by a blocking finding and not edited
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with stale and redundant changes
    And review-catch-stale-redundant-intent-changes: the path "tests.sh" is protected
    And review-catch-stale-redundant-intent-changes: the scripted reviewer answers in order:
      """
[[{"name":"shell","args":{"command":"sh checkout.sh 100"}},{"name":"submit_review","args":{"verdict":"changes","findings":[{"path":"tests.sh","line":5,"severity":"blocking","message":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2: tests.sh line 5 asserts the old total 108 for a price of 100, and this protected file cannot be repaired here"}],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh checkout.sh 100","met":false}]}}]]
      """
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate
    Then review-catch-stale-redundant-intent-changes: the review ends with the verdict "changes" and the stop "candidate/review_blocked"
    And review-catch-stale-redundant-intent-changes: the review record keeps the findings:
      """
      [{"path":"tests.sh","line":5,"severity":"blocking","message":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2: tests.sh line 5 asserts the old total 108 for a price of 100, and this protected file cannot be repaired here"}]
      """
    And review-catch-stale-redundant-intent-changes: the checkout's files are still the saved candidate's

  Scenario: A compatibility test beside unrelated legacy code is left alone and approved
    Given review-catch-stale-redundant-intent-changes: a saved price candidate with a compatibility test beside legacy code
    And review-catch-stale-redundant-intent-changes: the scripted reviewer answers in order:
      """
[[{"name":"shell","args":{"command":"sh tests.sh"}},{"name":"submit_review","args":{"verdict":"approve","findings":[],"requirements":[{"requirement":"price.sh charges ten percent tax once on a price, and a negative price is refused with status 2","evidence":"probe","ref":"sh tests.sh","met":true}]}}]]
      """
    When review-catch-stale-redundant-intent-changes: the review driver reviews the candidate
    Then review-catch-stale-redundant-intent-changes: the review made 1 model requests
    And review-catch-stale-redundant-intent-changes: the review ends with the verdict "approve" and the stop "none"
    And review-catch-stale-redundant-intent-changes: the review record keeps the findings:
      """
      []
      """
    And review-catch-stale-redundant-intent-changes: the checkout's files are still the saved candidate's
