# THE AI — what is left after the 2026-08-24 rewrite

## WHAT IS LEFT

1. **PLAY THE LAST THREE PASSES.** Unseen by play: the zone and the arc test,
   `close-in`, the camera's keep and its shake, the one-second hold on a
   landed body. Everything before those was played and signed off.
2. **PLAY'S OWN FREEZE IS NOT IDENTIFIED.** The soak
   (`e2e/002/machine-soak.spec.ts`, #135) plays machine against machine and
   fails on a turn that outlasts its clock and its beats. The freeze it found,
   a pig thrown against an object on a slope that never landed, is gone with
   the bounce off the side ([../facts/movement.md](../facts/movement.md)).
   Whether play's — "а в конце щас игра тупо зависла", the log ending on DEN
   firing a sniper rifle — was that one is not known: what is written of that
   log names no thrown pig. The parent walk in `pathfind.ts` stays bounded
   either way.
3. **A FOE is still not an obstacle.** Only the squad is. If play sees a pig
   shove an ENEMY rather than go round, the fix is a per-target exemption in
   the flood, not a bigger `BODY_CLEAR` — a blade's mark is 180 units off a
   body and the grid step is 128, so blocking foes at a body's width makes
   melee unreachable. That is why it is written this way.
4. **The lags were the price list's flood**, which is gone with it: the plan
   is the exe's list now (`docs/facts/computer-plan.md`). If a lag is still
   felt, it is measured again against the exe's own searches.
5. **THE BOUNDS OF THE FIRST MAP** — play's own report, its own entry below.
