# B17. WRITTEN AND NOT TESTED — two paths of this session's own work — 2026-09-01

Play asked the right question — "что не покрыто e2e то не важно так ведь? или ты
просто не написал?" — and the answer is the second one. These are gaps, not
judgements that the behaviour does not matter. Each is small; none was written
because the spec that would have caught it was not the spec being written at the
time. (The third, a bullet or a blade ending the acting pig's turn, is pinned by
`e2e/002/hit-ends-turn.spec.ts`.)

- **The barge from a JUMP.** Both specs in `002/tumble.spec.ts` drive
  `tumbles.fling` directly, which is the module's own path. A jump goes through
  the battle's DRIVING `updateLocomotion` and the `tumbles.barge(acting, …)`
  call beside it — a different call site, untouched by any test. It is also the
  one a player meets first, since jumping on a mate needs no weapon at all.
- **The acting pig as the VICTIM of a barge.** It routes through `battle.fling`
  onto `loco.airborne` rather than into `tumbles`, which is the seam that keeps
  one pig from having two flights. Nothing exercises it.

Neither is hard. What they want is one headless battle each — the shape
`002/cluster.spec.ts` already uses.
