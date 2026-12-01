// Review's stateful approval guarantees: the green pass is approved untouched
// (greenApproval, 0 repairs); a candidate that changed after the green pass is approved
// only after the caller verifies the changed tree (changedApproval, 1 repair).
module review_replay {
  var stage: int
  var repairs: int
  var verdict: str
  action init = all { stage' = 0, repairs' = 0, verdict' = "none" }
  action greenApproval = all { stage == 0, stage' = 1, repairs' = 0, verdict' = "approve" }
  action changedApproval = all { stage == 1, stage' = 2, repairs' = 1, verdict' = "approve" }
  action step = any { greenApproval, changedApproval }
}