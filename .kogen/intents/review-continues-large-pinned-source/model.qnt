module moving_source {
  // One pinned tree. Pending parts have not reached a model response.
  var s: {left: int, pending: int, delivered: int, misses: int, verdict: bool}
  action init = s' = {left: 6, pending: 0, delivered: 0, misses: 0, verdict: false}
  action read = all {s.left > 0, s.pending == 0, s' = s.with("pending", if (s.left >= 2) 2 else 1)}
  action arrive = all {s.pending > 0, s' = {left: s.left - s.pending, pending: 0, delivered: s.delivered + s.pending, misses: 0, verdict: false}}
  action losePending = all {s.pending > 0, s' = s.with("pending", 0).with("misses", s.misses + 1)}
  action stall = s' = s.with("misses", s.misses + 1)
  action submit = all {s.left == 0, s' = s.with("verdict", true)}
  action step = if (s.verdict or s.misses == 2) s' = s else any {read, arrive, losePending, stall, submit}
  val Coverage = s.left + s.delivered == 6 and s.pending >= 0 and s.pending <= s.left
  val IndependentVerdict = not(s.verdict) or (s.left == 0 and s.pending == 0)
  val BoundedStall = s.misses <= 2
}
