# The airburst (31)

- `[exe]` **An AIRBURST bursts on CONTACT, not in the air.** Record +0x10 is
  388, kind 0: speed 500, a blast field of 1536, force 2600, forty points.
  Arming 0 with row +0x1C's low byte 0 starts it in state 2, the contact class
  (0x43200C); the fuse of 125 in its row has no reader
  (`weapons/cluster.md`). It has the power gauge — record +0x14 is 1, and 31
  is in the gauge list at 0x493796 (`weapons/fire/gauge.md`) — so the press
  fills it and the release throws. `lib/game/grenade.ts`, the row of skill 31.
- `[exe]` **Then FIVE sub-shells.** Its destructor (0x4333DC) throws four at
  pitch 0x3B6 a quarter turn apart, measured off the shell's own yaw
  (0x433589), and a fifth dead vertical (0x433646), the one the camera rides
  (0x433709); heights 200 apart (0x4335AF..0x4335C1), full charge. Each is the
  mortar's twenty-point sub-shell, id 399. 40 + 5 × 20 = 140 on one body at
  the worst. `Lob.scatter`, thrown at `lobs.ts`'s detonation seam.
  `unit/airburst.spec.ts` fires one through the real attack.
- `[exe]` **A second FIRE press bursts it where it flies.** Row 0's +0x1D is
  1, the hand-detonate flag: the constructor copies it to the shot (0x4320CB)
  and a fresh FIRE press while it flies goes to 0x435B90, which finishes it
  that frame (0x494839, `weapons/missiles.md`). Its forty and its five
  sub-shells go off in the air. The flag is its own byte, not the contact
  class: the bazooka's rocket (row 10), the mortar's shell (row 42) and both
  TNTs (rows 52, 53) have it clear and are not set off by the press; the
  tank's airburst (47, row 48) has it set and goes the same way.
  `Lob.handDetonate` in `lib/game/grenade.ts`, read by `lobs.ts`'s
  `detonateNow`; `unit/handDetonate.spec.ts`.
- `[exe]` **The press is the pig's own, and reaches its last shot and the
  chain behind it.** It goes to `[pig+0x16C]`, the shot the pressing pig
  last fired (0x494829), and 0x435B90 passes it on to the next shot in that
  one's chain before finishing it (0x435E6F), up to the first without the
  flag. A burst chains the children it makes behind itself, in the order
  made; a shot's end hands the pointer to its previous, else its next, else
  nobody — and to nobody at once when its arm clears the tail's flag, as
  ten kinds' do: 0 the airburst's, 32 the super grenade's
  ([super-grenade.md](super-grenade.md)), 42 the mortar's, 48 and 51 the
  tank's airburst and mortar, 7 the MINE SHELL's, 39 the AP MINE's going
  off in the air, and 3, 5 and 41, which no row here carries (0x4357F4, 0x43588F..0x4358EE; `weapons/missiles.md` § Which shots
  one press reaches; `CLEARS_SEAT` in `lobs.ts`). So once an airburst has burst the next
  press reaches none of its sub-shells, which have no flag anyway; after a
  cluster has burst it reaches every bomblet, and after one bomblet has gone
  off on its own, the one made before it and those after. `lib/game/shotChain.ts`,
  kept by `lobs.ts`; `unit/handDetonate.spec.ts`, `unit/cluster.spec.ts`.
- `[exe]` **With no shot parked, the press goes to the pig's own controls.**
  The battle input handler tests `[pig+0x16C]` first, and only when it is nil
  does a press go on to the pig's own controls (0x494829,
  `weapons/missiles.md` § The pad STEERS the shot the camera rides). So once
  an airburst has burst, while its five sub-shells still fall, FIRE does what
  it does with nothing in the air. The turn having spent its blow, that is
  nothing: the turn's own rules swallow it. Once one sub-shell has ended, the
  pointer is on a neighbour again (0x4358C3..0x4358D9) and the press goes to
  that shell, which has no flag and is no steered shot, so nothing goes off
  and the pig's controls are not reached (0x494839, 0x494872).
  `parked` in `lobs.ts`, read by `attack.ts`, `battle/firing.ts` and
  `battle/aftermathBeat.ts`; `unit/pressNoShotParked.spec.ts`. The ARMED
  control set, in which FIRE goes to the shot, follows the same pointer
  (`battle/view.ts`): not armed while the sub-shells fall with nothing
  parked, armed while a doused grenade still parked sinks
  (`unit/armedParkedShot.spec.ts`). What the computer's second press does
  with it is [../computer-aim.md](../computer-aim.md) § The second press.
- `[exe]` **FIRE never sets off a planted charge, and does nothing for the
  rest of that turn.** The shot arm parks a laid TNT or 38 on the pig
  (0x47B41D) and puts the skill away (0x47CD83 → 0x4944F0); a laid mine is
  never parked (0x47B2C8..0x47B3AC). The handler 0x4947F0 runs only in modes
  11 and 13 (its callers 0x4951CD, 0x495283): the laying clip, a jump, door
  or climb inside the four seconds, and the waits at the turn's end, where it
  turns the charge's press away at 0x494882 (neither row carries +0x1D or a
  +0x1C of 3) and nothing else reads FIRE. In mode 6, the four seconds
  themselves, it does not run, and the press handler runs only with a skill
  in hand, which the laying took away (0x49156F..0x491580); the menu is shut
  (0x492A36). So the charge goes off on its fuse alone, and the pig keeps its
  walk, turn, aim and jump in the four seconds (`weapons/laid-charge-press.md`).
  `parked` in `lobs.ts` leaves planted charges out, which answers the same in
  every mode and keeps the ARMED control set down while the pig runs;
  `unit/plantedChargePress.spec.ts`. What a jump or a door does in the four
  seconds is in [../turns.md](../turns.md); a mine's own four seconds are #933's.
- `[exe]` **A press does nothing to a shot still arming.** 0x435B90's entry
  turns away a shot in state 0, its row's +0x14 arming frames
  (0x435BB3..0x435BC0; `weapons/missiles.md` § The HAND-DETONATE), and the
  run down the chain ends there. So a press in a grenade's or a bomblet's
  first three frames neither sets it off nor passes on down its chain, and a
  press from the third frame on bursts it. The airburst itself has no arming
  frames (row 0 +0x14 is 0, state 2 from the constructor, 0x43200C), so a
  press on its first frame bursts it. `armed` in `lib/game/grenade.ts`, read
  by `detonateNow` in `lobs.ts`; `unit/armingPress.spec.ts`.
- `[exe]` **It bursts as the mortar does: grey puffs, and no fireball.** The
  shell's effect 0x5A, drawn while the global at 0x51BAB8 is nil (0x4333DC,
  `weapons/cluster.md`), reads parameter row 3, the mortar's 0x58's row; each
  sub-shell's 0x4A (id 399, destructor 0x433249, pushed at 0x433295) reads row
  6, the bomblet's dry crack (`effects/rows.md`, § Row 3 and § Row 6).
  [effects.md](../effects.md) has both pictures. `AIRBURST_EFFECT` and
  `SUB_SHELL_EFFECT` in `lib/game/effects.ts`; `unit/mortarBurst.spec.ts`.
- `[exe]` **It flies as its shell, `WE_SUPAB`, not the `airbrst` in the
  hand.** Record +0x10 is 388 (0x4D7CB0, `weapons/cluster.md`), and row 388
  of the name table at 0x4D9680 is `WE_SUPAB` (`objects/name-table.md`); the
  hand holds model 19, `airbrst` (the fire arm 0x47AF2A). `PROJECTILE_MODEL`
  in `lib/game/ammo.ts`; `unit/projectileModels.spec.ts`. `[measured]` It is
  in all 61 `Maps/*.MAD` and not in `Chars/WEAPONS.MAD`, so it comes off the
  map with the scenery (`SPAWNED_MODELS`), as every projectile does
  ([projectile-models.md](projectile-models.md)).
- `[exe]` **Its report is the mortar's, a touch lower.** The fire arm plays
  index 0x29, `L_MORT`, at volume 100 and pitch 95 (0x47AF2A,
  `weapons/cluster.md`), where the mortar's own arm plays it at 100
  (0x47ADE5). Once a throw: the five sub-shells are made by the destructor,
  not by a fire arm, and the constructor plays nothing for them
  (`weapons/fire/throw-sounds.md`). `BARREL_SOUND` 31 in
  `src/renderer/src/audio/battle.ts`; `unit/barrelSounds.spec.ts`,
  `unit/airburst.spec.ts`.
