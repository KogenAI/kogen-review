module model {
  type State = {phase: str, defects: int, tree: int, green: int, judged: int, reason: str, spent: bool}
  var s: State
  action init = s' = {phase: "working", defects: 2, tree: 0, green: 0, judged: -1, reason: "", spent: false}
  action step = any {
    all {s.phase == "working", s' = {...s, spent:true}},
    all {s.phase == "working", s.defects > 0, s' = {...s, defects:s.defects-1, tree:s.tree+1}},
    all {s.phase == "working", s.defects > 0, s' = s},
    all {s.phase == "working", s.defects == 0, s' = {...s, judged:s.tree, phase:"checking"}},
    all {s.phase == "checking", s' = {...s, green:s.tree, phase:"approved"}},
    all {s.phase == "approved", s' = {...s, phase:"committed"}},
    all {s.phase == "working", nondet cause = Set("scope", "protected", "environment", "stalled", "provider").oneOf()
      s' = {...s, phase:"stopped", reason:cause}},
    all {s.phase == "stopped", s' = {...s, phase:"working", reason:""}},
    all {s.phase == "committed", s' = s}
  }
  val Exact = s.phase == "committed" implies (s.tree == s.green and s.tree == s.judged and s.defects == 0)
  val Reason = s.phase == "stopped" implies s.reason != ""
  val RepairOpen = (s.phase == "working" and s.spent and s.defects > 0) implies s.judged != s.tree
}
