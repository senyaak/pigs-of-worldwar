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
- `[exe]` **What a burst sounds like.** 8's round is the rifle's own
  `L_RIFLE` (index 0x2B) at volume 100 and pitch 100 (0x47A41F), so a rifle
  burst is three rifle reports. 9's round is index 0x27, `L_MGUN`, at volume
  100 and pitch 100 (0x47A5BD), so its eleven rounds are eleven of those. 10's
  round is its own `L_HVYMG` (index 0x26) at volume 100 and pitch 85
  (0x47A6B2). The PILLBOX's 45 plays 9's sample at 10's pitch: its arm
  (0x47B5EC) plays index 0x27, `L_MGUN`, at volume 100 and pitch 85 every
  round (0x47B62F, `weapons/emplaced.md`). 14's round makes no sound at
  all; the BURST plays `L_FLAME` (index 0x25) at 100/100 on frames 20 and 60
  (0x479D0C..0x479E3C), so a flame thrower's press is heard as two sounds,
  not seventeen. The test for that sound is for 14 and the pillbox's 46
  (0x479D0C), and 46's arm plays no report of its own (0x47B6B7..0x47B76C,
  `weapons/emplaced.md`), so a pillbox's flame thrower is heard the same: two
  sounds, on the same two frames.
  `weapons/fire/burst.md`. Built as `BARREL_SOUND` and
  `BURST_SOUND` (`src/renderer/src/audio/battle.ts`), the burst's frames as
  `Cadence.noise` and the `burstNoise` event (lib/game/bullets.ts).
- `[exe]` **8 RIFLE BURST kicks up.** After each of its three rounds the sights
  go up 16 of 4096ths of a turn, 1.4° (0x479CBD), so the rounds leave 0, 16 and
  32 above the aim and the sights are left 48 up; the pig keeps facing the same
  way. The kick is a change of the aim like any other: it stops at the sights'
  own stop and is refused to a pig that may not act. `weapons/fire/burst.md`.
- `[exe]` **8's three rounds leave from one pose.** While the burst runs the pig's
  update runs it and nothing after it (0x46E438, 0x46E43D), so the stand and its
  idle picker (0x46F237..0x46F4EA) wait: the pig stands still in the clip, and on
  the frame of it, it fired the first round in. Only the arms go up with the kick,
  and the muzzle with them, about 4 a round. `weapons/fire/burst.md`,
  `anim/standing-arm.md`. Built as `standsInBurst` (lib/game/battle/burst.ts), in
  the turn's own beat and in the one after a blow. `unit/burstSweep.spec.ts`.
- `[exe]` **The machine guns and the flame thrower sweep the pig.** 9 and 10 turn
  it 9 of 4096ths left on each of the wind-up's twenty frames and 9 right on each
  frame after it, a round leaving before its own frame's turn (0x479CF5,
  0x479D03): the first round goes 180 left of the aim, about 16°, the middle one
  straight on, the last 180 right, and the pig is left facing 189 right. 14 does
  the same to frame 60 and then turns back left (0x479C26), its last eight rounds
  running from 153 right to 162 left, and is left facing 171 left. The pitch does not
  move. `weapons/fire/burst.md`.
- `[exe]` **A pillbox's 45 and 46 sweep the pillbox** through the same angles: they
  ask for 36 a frame (0x479C15, 0x479C50) and a building turns by a quarter of
  what is asked (0x4402B0). It turns as it does under the keys, its box with it,
  the pigs it swings into thrown (`objects/buildings.md` § It turns whole).
- `[exe]` **Nobody steers a burst**: no key, stick or computer turns or aims the pig
  while it runs, and the computer's own bursts kick and sweep the same
  (`weapons/fire/burst.md` § Nobody steers it).
- `[exe]` **What a burst did to its shooter stays.** Nothing turns the pig or the
  sights back, at the end or when a hit cuts the burst short (0x467BD6). A pig
  thrown into the air by something that does not hurt it fires on, but is not
  turned (0x46AF3E) nor kicked until it is back on its feet. Down again on dry
  ground, the shooter of 9, 10 and 14 is turned at once and shuffles from the first
  turned frame, with no get-up: the turn asks only whether the clip worn is 4
  (0x46C3B9). 8's lies at the get-up's first frame until the burst is over, and gets
  up then only with a round left; with none an idle clip takes the get-up's place
  (0x46E76E..0x46E888).
  `weapons/fire/burst.md` § Thrown and down again mid-burst.
- `[exe]` **The pig a burst turns wears clip 4**, the turn on the spot, backwards
  while it goes left and forwards while it goes right, at 9/32 of the speed a held
  key plays it. In the water the clip it wears stays. A pig in a pillbox shuffles
  nothing: its turn goes to the box (0x46AF4C..0x46AF6C). Nor does the held view of
  a gun, which stops the clip (0x46C388..0x46C395), stand in a burst's way: the
  press puts the camera elsewhere (0x46946D).
  `weapons/fire/burst.md` § What the pig wears, 0x46C36F..0x46C406.
- `[exe]` **The sweep's footfalls go by the backward rule to its end.** The clip was
  put on to run backwards and nothing changes that while the burst runs (0x46C3C6,
  0x471F0A, 0x473356..0x473367), so on the way right too the last footfall comes
  first, each as soon as the cursor is at or under its phase. Heard: one early in the
  wind-up, two on two frames running halfway through the rounds of 9 and 10, and for
  14 one more late in its way back left. `weapons/fire/burst.md` § What is heard of
  it. Built as `Anim.drive` (lib/game/anim.ts) and the driven clip's pump
  (lib/game/keyFrames.ts).

  Built as `Cadence.kick` and `Cadence.turns` (lib/game/projectile.ts), counted
  out in lib/game/bullets.ts and done to the pig in lib/game/battle/burst.ts; a
  frame's turn is spread over its 40 ms, so the pig goes round smoothly and each
  round still leaves at the exe's angle. `unit/burstSweep.spec.ts`.
- `[measured]` **The two indices are those files.** Entry 0x26 of
  `Audio/sfxday.srl` is `L_HVYMG` and entry 0x25 is `L_FLAME`
  (`e2e/002/audio.spec.ts`, "the sound banks are numbered lists of files").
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
  the earlier ones by then, four frames on for 9, 10 and the pillbox's 45,
  five for 14 and 46, ten for 8 — not a fresh throw of the burst's running
  total. **The pillbox's rounds knock like the hand guns'**: kinds 0x2C and
  0x2D pass the routine's filter (0x478744, 0x478749), the 48 is a literal
  every kind but the shotgun's takes (0x478A92, 0x478A9D), and no field of
  the weapon row gates it, so each of 45's eleven and 46's seventeen rounds
  that lands adds its 48, an absorbed round's too
  (`unit/pillboxBursts.spec.ts`). Built as `Knock` in
  lib/game/bullets.ts, the body's speed read through `Battle.motion`
  (lib/game/battle/flight.ts `motionOf`); a volley's pellets, landing with no
  frame between them, sum the same way
  ([../knock-and-throw.md](../knock-and-throw.md)).
- `[measured]` **What the gun bench's dummy takes**
  (`e2e/000/proving-bench-guns.spec.ts`, the nearest dummy, 2560 from the pig, on
  the line of the aim): 9, 10 and 14 land one round, the one the sweep looses
  straight on, for 20, 40 and 30. The rounds either side of it go by at 140 and
  more to the side, past the 80 a pig is wide. 8 lands two for 15 each: its third,
  32 up, goes over the pig's box from about 2460 on, and lands too on a dummy
  600 off.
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
- `[exe]` **The same hit calls off a single shot still in its fuse.** The arm
  that cuts the burst also clears the shot pending between the press and the
  fire (0x467BE8), and the pig's update calls `Pig::Attack` only while that is
  up (0x46DBC3, `speech/line-handle.md`). So a pig hurt for any amount but
  none between its FIRE press and its shot — the ten-frame fuse, and the
  shout's line the shot waits on after it — fires nothing, and spends no
  round, since the round is spent where the shot leaves (0x46975E). A hit for
  exactly 0 leaves it running (0x467B7F). `damage/hit-cancels-attack.md`,
  `weapons/fire/pig-fire-does-not-fire.md`. Built as `Attack.hurt`
  (lib/game/attack.ts) for every press whose fuse is the attack's own — a
  gun, a throw or a laid charge after its gauge, the jetpack, the guided and
  homing missiles — wired in lib/game/battle/attackCut.ts; the same arm
  restarts the count of frames outside the box
  ([../map-limit.md](../map-limit.md)). `unit/hitCancelsShot.spec.ts`.
- `[exe]` **…and every other skill still in its fuse.** `Pig::Fire` raises the
  same pending shot for each of them (0x469374), so the hit calls off a swing
  and 51 to 56 too: no clip, no act, and nothing spent, the clip and the spend being `Pig::Attack`'s (0x46971A,
  0x46975E). The press's shout or mutter plays on. A blow has then ended the
  turn (0x467C6B), the HEALING HANDS' too, which keep it when they land. Built
  as `hurt` in lib/game/strikes.ts, lib/game/healing.ts and lib/game/gesture.ts
  (51, 53 to 56), wired beside `Attack.hurt`. `unit/hitCallsOffSkill.spec.ts`.
- `[exe]` **A hit after the clip has started: what acts at the clip's END never
  does.** The same arm lowers the mid-attack flag (0x467BDB), and the end of the
  sequence, where 51 SUICIDE, 53 MEDIC, 54 PICK POCKET, 55 HIDE, 56 SHOCKWAVE,
  58 AIR STRIKE and 59 act, runs only with it up (0x473600, 0x47361F). The use
  is spent already. The clip itself runs on, and its own sounds with it
  (0x473733). `damage/hit-cancels-attack.md` § The clip mid-way. Built as `hurt`
  in lib/game/gesture.ts and lib/game/airStrike.ts. `unit/hitInClip.spec.ts`.
- `[exe]` **…and what acts IN the clip is stopped by the throw, not the hurt.**
  A grenade leaves the hand, a charge goes down, the HEALING HANDS land and a
  blade strikes at events of the clip, which ask no flag (0x474DA8). A blow that
  makes the pig fly puts the flight's clip over the attack's (0x470C70,
  0x470CF5), so an event still to come never does: no grenade, no charge, its
  round spent all the same. One already past is not taken back. A hurt that
  throws nobody leaves the clip to its event. `damage/hit-cancels-attack.md`.
  Built as `thrown` in the same modules and lib/game/attack.ts, wired in
  lib/game/battle/attackCut.ts. `unit/hitInClip.spec.ts`.
- `[exe]` **The turn after a shot called off ends as it would have after the
  shot.** What it does is settled at the press, by the skill's record
  (0x494315..0x494340), and a blow on the acting pig ends it anyway (0x467C6B).
  `damage/hit-cancels-attack.md` § A single shot in its fuse. The remake's turn
  is spent at the press too (lib/game/spend.ts).
- **The beat after a blow waits for the burst's last round**, not its first:
  the wait comes after the weapon's use and a burst is one use. Every wait that
  asks whether the shooting is over asks `Bullets.busy()`, which counts a burst
  between two rounds.

## Divergences

- `[gap]` **A pig that landed on dry ground in its own burst is still getting up when
  the burst is over**, as the exe has it: its flag outlives the get-up's clip, and the
  pig may not act the while. What it wears goes by the rounds left. With none the
  weapon is put away, the pig's own clip stands still for it, an idle clip follows,
  and the pig may act when that one has played once (0x479EC3, 0x46E76E..0x46E888).
  With a round left clip 4 goes on: put on for a turn right, it plays its pass out at
  a held key's speed; put on for a turn left, it runs backwards with no end until the
  pig moves or something gives it another clip (0x46EB4D, 0x46EB69;
  `weapons/fire/burst.md` § Thrown and down again mid-burst). The remake drops the
  get-up as the turn takes its clip, and the pig stands about after, rounds left or
  none.
- `[gap]` **A burst stops its shooter's flight and get-up too**, whose arms the update
  does not reach while it runs (0x46E43D): the flight's clip, with its spin, and the
  get-up of 8's, which waits for the burst's end and with no round left never plays:
  the idle clip takes its place. The remake plays them on
  (senyaak/pigs-of-worldwar#1803).
- `[gap]` **A burst in the water runs the worn clip at its own rate**, where the exe
  moves its cursor by the turn, 9/32 of a step and backwards to the left
  (0x46C3F1..0x46C406).
