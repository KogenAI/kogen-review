module recorded_refs {
  // A reference indexes this review's retained shell observations.
  var s: {runs: List[{tree:int,ok:bool}], tree:int, verified:int, cited:int}
  action init = s' = {runs:[],tree:0,verified:-1,cited:-1}
  action step = any {
    all { s.cited == -1, s.runs.length() < 3,
      nondet ok = Set(true,false).oneOf()
      s' = s.with("runs", s.runs.append({tree:s.tree,ok:ok})) },
    all { s.cited == -1, s' = s.with("tree", 1-s.tree) },
    all { s.cited == -1, s' = s.with("verified", s.tree) },
    all { s.cited == -1, nondet ref = 0.to(3).oneOf()
      if (ref < s.runs.length()) {
        if (s.runs[ref].ok and s.runs[ref].tree == s.tree and s.verified == s.tree)
          s' = s.with("cited",ref) else s' = s
      } else s' = s },
    s' = s // reset retains the history, but grants no new evidence
  }
  val BoundProof = if (s.cited < 0) true else
    (s.runs[s.cited].ok and s.runs[s.cited].tree == s.tree and s.verified == s.tree)
}
