# How the computer works the targeting view

34 HOMING MISSILE, 57 SPECIAL OPS, 58 AIR STRIKE and 59 CLUSTER AIR STRIKE,
the arm 0x4463E0 (`ai/targeting-arm.md`; what follows the press,
`ai/targeting-arm-after.md`). The arm is `lib/game/targetingArm.ts`; the hands
carry it out on the player's own view and keys as the order `target`
(`lib/game/actuator.ts`, `lib/game/homingAim.ts`); the brain says which skill
and which point (`lib/game/grunt.ts`). What each is priced at is
[computer-plan.md](computer-plan.md) § The price of the special kit. Specs:
`unit/targetingArm.spec.ts`, `unit/grunt.spec.ts`, `unit/specialPrice.spec.ts`,
`unit/airCalled.spec.ts`.

- `[exe]` **The view glides straight onto the point.** The computer takes the
  weapon, which opens the view (0x446659..0x446676), and moves its cursor each
  frame by what is left to go, at most 256 an axis, until the spot looked at is
  within about 23 units of the point (0x4466A2..0x44681F). It is not held to the
  edge the pad holds a player to (0x49F2A0, 0x49F2B0).
- `[exe]` **The point.** 58 and 59: the target itself. 34: the middle of the
  target and every other enemy within 1536 of it, or the target when it stands
  alone (0x4478E0..0x447914; `crowdMiddle` in `lib/game/targetPick.ts`). 57:
  the spot search's choice, and the target itself when the price came from the
  skill just picked up alone, as it can up to round 20 (0x443916).
- `[exe]` **The strike's bearing.** For 57..59 the PAGE keys then turn the
  airship's bearing, the shorter way, to the quarter-turn that brings it in
  over the middle of the map toward the point's side (0x4466D0..0x4467A0). It
  stands there a little over a second, and presses once
  (0x4467A3..0x4467B7, 0x446830..0x446851).
- `[exe]` **34 after its press.** The press puts the target down, snapped onto
  the nearest pig within 1024 (0x497B40), and the pig turns to face it. The
  computer raises the launcher to 0x2D6, about 64°, within 0x10 of it
  (0x446572..0x4465BF), waits a second more (0x4465C2..0x4465E9), then fills
  the gauge until it is within 0x4F of half the distance to the point it aimed
  for, not to the pig the target snapped onto, and lets go
  (0x4465EF..0x446656). The missile flies itself from there.
- `[exe]` **After the press the pig neither walks nor turns**, and the turn
  passes once everything is still: what the arm goes on answering is read by
  nothing in the modes the press leaves (0x4951A0, 0x495240, 0x4947F0).
- `[exe]` **From inside a building or a vehicle** the arm is the same and it
  presses from its seat; the lister offers 57..59 there and not 34
  (0x4422B8..0x4422D4). 57 leaves the seat as it boards, by no door
  (0x469B7F..0x469BAC); 58 and 59 stay in.
- `[exe]` **The flag of an air strike called** (`airCalled` in
  `lib/game/battle/state.ts`): anybody's 58 or 59 raises it (0x494208), and so
  does the skip-turn ladder's last crate (0x4972F9, [turns.md](turns.md)). Only
  a new battle lowers it. The price of 58 and 59 reads it.
- `[gap]` **Under its canopy a dropped 57 pig drifts toward the point**
  (0x446560, 0x494945). Not built:
  [#1290](https://github.com/senyaak/pigs-of-worldwar/issues/1290), after the
  canopy itself, [#828](https://github.com/senyaak/pigs-of-worldwar/issues/828).
