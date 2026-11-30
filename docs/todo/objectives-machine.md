# The OBJECTIVES machine — what is still open

A record's ACTION is a 20-byte command built at LOAD (0x4A7130) from POG fields
14 (the opcode), 15 (its low byte the label it waits on, its high byte a value),
16 (an amount) and 25/27 (a tile), and `Object::RunScript` (0x4AA170) runs it
when the object is finished, on the opcode through the 23-entry byte table at
0x4AA814. `script/notes.md` and `skills/crate-makers.md` carry the read.

**Built**: opcodes 20..23, the chain that places (`lib/game/script.ts`), and
opcodes 1 and 13, the supply and medical crate with the sergeant's files 05 and
06 ([../facts/objectives.md](../facts/objectives.md)).

**Still open:**

- **The medal arms.** Opcodes 2 and 14 make model 0x17, a medal, at the tile and
  say file 07; 4 and 16 take `[cmd+3]` off the acting pig's `[pig+0x1DE]` and
  say file 08. They need the medal tally first —
  [sergeant-medals.md](sergeant-medals.md).
- **Opcode 7**, run from 0x4A7730 (a moving object re-filed in the map) rather
  than from RunScript, makes model 0x15 or 0x14 like opcode 1; 25 shipped
  records carry it. 8 makes a medal there, 9 nothing.
- **The link partner**: 0x4A7600, the arm that finds a second record by its link
  byte when an object is finished, and files 09 and 10 hanging off it.
- **Carriers that cannot finish yet.** Most records of opcodes 1 and 13 sit on a
  BUILDING (PILLBOX, BIG_GUN, TENT_S), a VEHICLE (TANK, AM_TANK) or a spawn
  MARKER, whose command runs when the building is destroyed (0x43F68A), the
  vehicle destroyed (0x49A1BA) or the marker's pig dies (0x468AE5). The remake
  destroys none of the first two and does not run a dead pig's marker command,
  so only the breakable scenery among them drops today (MASHED's bridge, BOOM's
  walls, ARTGUN's dummies). [#379](https://github.com/senyaak/pigs-of-worldwar/issues/379).
- **What the made crate does not show yet**: the camera going to look at it
  (0x4661A0 on its "just placed" byte), the switch-on's sound 0x46 and canopy
  (0x466010), the settle beat 0x495420, its blip on the battle map, and the
  sergeant keeping quiet while a line of his is still playing (0x43BB10).
  [#378](https://github.com/senyaak/pigs-of-worldwar/issues/378).
- **A crate off the training ground has no command in the exe** (0x4A62B2 needs
  the training flag and a non-zero wait byte); `commandOf` gives every crate
  one. Nothing reads the difference yet but the opcode-13 guard, and only for a
  group waiting on label 0.
