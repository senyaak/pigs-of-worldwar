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
- `[gap]` **A second FIRE press does not burst it in the air.** Row 0's +0x1D
  is 1, the hand-detonate flag (`weapons/missiles.md`, 0x435B90), so the exe
  lets a second press set it off where it flies; `lobs.ts`'s `detonateNow`
  passes over every contact row. [#244](https://github.com/senyaak/pigs-of-worldwar/issues/244)
- `[gap]` **Its bursts are drawn as a grenade's.** The shell's effect 0x5A is
  parameter row 3 and its children's 0x4A is row 6 (`weapons/cluster.md`);
  `effectField.ts` draws neither row for those ids and falls to row 0, and so
  do the mortar's 0x58 (row 3 too) and its sub-shells. [#245](https://github.com/senyaak/pigs-of-worldwar/issues/245)
- `[gap]` **It flies as the model in the hand**, `airbrst`: id 388 is
  `WE_SUPAB` in the name table (`objects/name-table.md`), and
  `lib/game/ammo.ts` does not wire it. [#246](https://github.com/senyaak/pigs-of-worldwar/issues/246)
- `[gap]` **Its report is not played.** The fire arm plays index 0x29,
  `L_MORT`, at pitch 95 (0x47AF2A, `weapons/cluster.md`); `BARREL_SOUND` has
  no line for 31. [#247](https://github.com/senyaak/pigs-of-worldwar/issues/247)
