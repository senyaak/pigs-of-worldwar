# The bursts: 8 RIFLE BURST, 9 MACHINE GUN, 10 HEAVY M-GUN, 14 FLAME THROWER, and the pillbox's 45 and 46

- `[exe]` **One press looses a BURST, not a round.** The after-fire switch sends
  8, 9, 10 and 14 to an arm that fires nothing and starts a counter (0x4699E4); the
  pig's update then counts it up once an update, on the fuse's own clock, from 0
  on the update the fuse runs out, and calls the whole fire routine on the
  frames the gun's cadence names (0x479BD0, set-up table 0x479EE0, firing table
  0x479F20). `weapons/fire/burst.md`.
  - **8 RIFLE BURST: three rounds, on frames 0, 10 and 20** — the first on the
    fuse's frame, where every single-shot gun fires.
  - **9 MACHINE GUN and 10 HEAVY M-GUN: nothing for twenty frames, then
    eleven rounds, frames 20, 24 .. 60** — one set-up arm for both (0x479C09).
  - **14 FLAME THROWER: nothing for twenty frames, then seventeen rounds,
    frames 20, 25 .. 100** (set-up arm 0x479C26).
  - **The PILLBOX's two take the hand guns' arms**: the after-fire switch
    sends 45 and 46 to the same counter (0x4699E4), the set-up map gives 45
    the arm of 9 and 10 (0x479F1D, 0x479C09) and 46 the flame thrower's
    (0x479F1E, 0x479C26), and the firing map sends both to the machine guns'
    arm (0x479CC7). So **45 HEAVY M-GUN winds up twenty frames and looses
    eleven rounds, frames 20, 24 .. 60**, and **46 FLAME THROWER seventeen,
    frames 20, 25 .. 100**. `unit/pillboxBursts.spec.ts`.

  Built as `Projectile.cadence` (lib/game/projectile.ts) and the burst in
  `createBullets` (lib/game/bullets.ts), which looses the press's own frame and
  then the rest in `update`.
- `[exe]` **Each round is a whole shot: its own flash, one projectile.** The
  arms of 8 (0x47A3EA), 9 (0x47A588), 10 (0x47A67D) and 14 (0x47A951) do not
  loop; each builds one projectile, and all but 14's play their sound (0x47A41F,
  0x47A5BD, 0x47A6B2). `weapons/fire/burst.md`, "One round, one call". So
  `fired` goes out once a round, where the shotgun's ten pellets are one call
  and one report.
- `[exe]` **What a burst sounds like.** 10's round is its own `L_HVYMG` (index
  0x26) at volume 100 and pitch 85 (0x47A6B2). 14's round makes no sound at
  all; the BURST plays `L_FLAME` (index 0x25) at 100/100 on frames 20 and 60
  (0x479D0C..0x479E3C), so a flame thrower's press is heard as two sounds,
  not seventeen. The test for that sound is for 14 and the pillbox's 46
  (0x479D0C), and 46's arm plays no report of its own (0x47B6B7..0x47B76C,
  `weapons/emplaced.md`), so a pillbox's flame thrower is heard the same: two
  sounds, on the same two frames.
  `weapons/fire/burst.md`. Built as `BARREL_SOUND` and
  `BURST_SOUND` (`src/renderer/src/audio/battle.ts`), the burst's frames as
  `Cadence.noise` and the `burstNoise` event (lib/game/bullets.ts).
- `[exe]` **The press spends one round of the slot; the burst's rounds spend
  none** (0x469795, `weapons/fire/burst.md`). `attack.ts` spends at the press,
  as for every gun; a pillbox's 45 or 46 spends one round of the building's
  cell a press, burst and all ([../buildings.md](../buildings.md)).
- `[exe]` **One burst, one hit counter.** The counter of hits a body has taken
  is zeroed at the press (0x46965E) and the burst never goes back there, so
  the first-hit rule runs across the whole burst. 9 is kind 0x10, `edi` 5
  (byte map 0x478B18): the first round a body takes pays 4 × 5 = 20, the next
  four are absorbed, the rest pay 4 — **44 when all eleven land**. 10 is kind
  0x11 and 14 kind 0x17, both `edi` 5: **40 then 8s, 88 for eleven**, and
  **30 then 6s, 102 for seventeen**. The pillbox's two are on the same rule:
  45 is kind 0x2C (map byte 0x478B34, case 3) and 46 kind 0x2D (0x478B35,
  case 4, the hand flame thrower's case), both `edi` 5 —
  **40 then 8s, 88 for eleven** for 45, and **20 then 4s, 68 for seventeen**
  for 46. 8 is kind 0x0E, `edi` 1: **15 a round, 45 for three**.
  `weapons/fire/burst.md`, `weapons/fire/hit-by-projectile.md`. The AI
  prices them so (`volleyDamageOf`).
- `[exe]` **Each round's knock adds to the speed the body has when it
  lands.** `Pig::HitByProjectile` hands its 48 to 0x4A9260, which ADDS it to
  the body's velocity along the round's own launch pitch and bearing
  (0x478AA1, `weapons/fire/hit-by-projectile.md`), so a
  burst's later round puts its 48 on top of whatever the flight has made of
  the earlier ones by then, four frames on for 9 and 10, five for 14, ten for
  8 — not a fresh throw of the burst's running total. Built as `Knock` in
  lib/game/bullets.ts, the body's speed read through `Battle.motion`
  (lib/game/battle/flight.ts `motionOf`); a volley's pellets, landing with no
  frame between them, sum the same way
  ([../knock-and-throw.md](../knock-and-throw.md)).
- `[measured]` **What the gun bench's dummy takes**
  (`e2e/000/proving-bench-guns.spec.ts`, every round level, so every knock a
  level add that skims the dummy along the strip): 8 lands all three rounds,
  45; 9 all eleven, the whole 44, the dummy still moving when each later
  round adds its 48 (it leaves at 75, 88 … 150 a frame); 10 seven, the
  third that pays finding 2 of the grunt's 50 left, so the dummy dies on
  it; 14 four, 30, the throws taking the dummy off the rounds' path before
  the sixth.
- `[exe]` **A hit on the shooter cuts its burst short.** `Pig::TakeDamage`
  clears the burst flag (0x467BD6) on every call with an amount that is not
  zero, whatever the cause — a blow, water, poison, a fall — and the pig's
  update calls the burst routine only while the flag is set, so a pig hurt
  while its burst still owes rounds fires none of them, nor the burst's own
  noises; the rounds already out fly on. A hit for exactly 0 jumps past the
  arm (0x467B7F) and the burst runs on. `damage/hit-cancels-attack.md`. Built
  as the `hurt` event `hurtPig` announces for any amount but none
  (lib/game/health.ts) and `Bullets.cut` (lib/game/bullets.ts), wired in
  lib/game/engine.ts.
- **The beat after a blow waits for the burst's last round**, not its first:
  the wait comes after the weapon's use and a burst is one use. Every wait that
  asks whether the shooting is over asks `Bullets.busy()`, which counts a burst
  between two rounds.

## Divergences

- `[gap]` **Where the rounds go after the first.** Each round leaves along the
  sights and the pig's heading as they stand. The exe calls `Pig::Aim` with 16
  after each round of 8 (0x479CBD), past a gate not read for a burst, and turns
  something through `[vtbl+0x20]` every frame of the bursts of 9, 10 and 14
  (0x479CF5); neither
  is read through (`weapons/fire/burst.md`, "What is still open"), so neither is
  built.
- `[gap]` **What a pillbox's 45 sounds like a round.** Each of its eleven
  rounds borrows the rifle's report (`BARREL_SOUND` names no sound for 45). The
  exe's arm plays index 0x27 at volume 100 and pitch 85 (`weapons/emplaced.md`),
  the index 9 MACHINE GUN also plays, which is not wired yet (#283).
