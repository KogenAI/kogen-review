Feature: A locked copy mismatch problem names the mismatched rendered facts
  This feature drives review.NewExternal over a fake executor that returns scripted structured
  verdicts, reviewing a saved Git candidate whose approved Intent locks one copy obligation. The
  first verdict is an approve verdict citing a passed acceptance scenario, whose row for the locked
  requirement records the rendered observation given in the scenario, so it is refused by the
  locked copy rule; the feedback the executor receives in round 2 carries the problem text of the
  refusal. The second verdict is a valid approve verdict that records the declared facts exactly.

  Scenario: An approval whose row for a locked copy obligation records the correct surface, copy and role but a different accessible name is checked
    Given review-locked-copy-problem-names-fields: the external review driver is built
    And review-locked-copy-problem-names-fields: the approved Intent locks requirement "R1" at surface "checkout dialog" with copy "Pay now", role "button" and name "Pay"
    And review-locked-copy-problem-names-fields: acceptance scenario "S" passed on the candidate
    And review-locked-copy-problem-names-fields: the fake executor first returns an approve verdict whose row for the locked requirement has the rendered observation below, and then a valid approve verdict:
      """
      {"surface": "checkout dialog", "copy": "Pay now", "role": "button", "name": "Pay later"}
      """
    When review-locked-copy-problem-names-fields: an external review with a round cap of 6 runs
    Then review-locked-copy-problem-names-fields: the executor received 2 rounds of input
    And review-locked-copy-problem-names-fields: the problem told in round 2 is the only problem
    And review-locked-copy-problem-names-fields: the facts named by the problem told in round 2 are "name"
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is missing
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is not a string
    And review-locked-copy-problem-names-fields: the problem told in round 2 prints none of the approved values "checkout dialog", "Pay now", "button" and "Pay"
    And review-locked-copy-problem-names-fields: the problem told in round 2 keeps the sentence about observing the candidate

  Scenario: A locked copy row that omits the role key from its rendered observation is checked
    Given review-locked-copy-problem-names-fields: the external review driver is built
    And review-locked-copy-problem-names-fields: the approved Intent locks requirement "R1" at surface "checkout dialog" with copy "Pay now", role "button" and name "Pay"
    And review-locked-copy-problem-names-fields: acceptance scenario "S" passed on the candidate
    And review-locked-copy-problem-names-fields: the fake executor first returns an approve verdict whose row for the locked requirement has the rendered observation below, and then a valid approve verdict:
      """
      {"surface": "checkout dialog", "copy": "Pay now", "name": "Pay"}
      """
    When review-locked-copy-problem-names-fields: an external review with a round cap of 6 runs
    Then review-locked-copy-problem-names-fields: the executor received 2 rounds of input
    And review-locked-copy-problem-names-fields: the problem told in round 2 is the only problem
    And review-locked-copy-problem-names-fields: the facts named by the problem told in round 2 are "role"
    And review-locked-copy-problem-names-fields: the problem told in round 2 says role is missing
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is not a string
    And review-locked-copy-problem-names-fields: the problem told in round 2 prints none of the approved values "checkout dialog", "Pay now", "button" and "Pay"

  Scenario: A locked copy row whose copy is wrong and whose surface is wrong, with role and name correct, is checked
    Given review-locked-copy-problem-names-fields: the external review driver is built
    And review-locked-copy-problem-names-fields: the approved Intent locks requirement "R1" at surface "checkout dialog" with copy "Pay now", role "button" and name "Pay"
    And review-locked-copy-problem-names-fields: acceptance scenario "S" passed on the candidate
    And review-locked-copy-problem-names-fields: the fake executor first returns an approve verdict whose row for the locked requirement has the rendered observation below, and then a valid approve verdict:
      """
      {"surface": "cart page", "copy": "Buy", "role": "button", "name": "Pay"}
      """
    When review-locked-copy-problem-names-fields: an external review with a round cap of 6 runs
    Then review-locked-copy-problem-names-fields: the executor received 2 rounds of input
    And review-locked-copy-problem-names-fields: the problem told in round 2 is the only problem
    And review-locked-copy-problem-names-fields: the facts named by the problem told in round 2 are "surface, copy"
    And review-locked-copy-problem-names-fields: the problem told in round 2 prints none of the approved values "checkout dialog", "Pay now", "button" and "Pay"
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is missing
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is not a string

  Scenario: A locked copy row whose rendered copy is a number instead of a string is checked
    Given review-locked-copy-problem-names-fields: the external review driver is built
    And review-locked-copy-problem-names-fields: the approved Intent locks requirement "R1" at surface "checkout dialog" with copy "Pay now", role "button" and name "Pay"
    And review-locked-copy-problem-names-fields: acceptance scenario "S" passed on the candidate
    And review-locked-copy-problem-names-fields: the fake executor first returns an approve verdict whose row for the locked requirement has the rendered observation below, and then a valid approve verdict:
      """
      {"surface": "checkout dialog", "copy": 7, "role": "button", "name": "Pay"}
      """
    When review-locked-copy-problem-names-fields: an external review with a round cap of 6 runs
    Then review-locked-copy-problem-names-fields: the executor received 2 rounds of input
    And review-locked-copy-problem-names-fields: the problem told in round 2 is the only problem
    And review-locked-copy-problem-names-fields: the facts named by the problem told in round 2 are "copy"
    And review-locked-copy-problem-names-fields: the problem told in round 2 says copy is not a string
    And review-locked-copy-problem-names-fields: the problem told in round 2 says no fact is missing
