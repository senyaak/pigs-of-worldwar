# The OBJECTIVES machine — what is still open

A record's ACTION is a 20-byte command built at LOAD (0x4A7130) from POG fields
14 (the opcode), 15 (its low byte the label it waits on, its high byte a value),
16 (an amount) and 25/27 (a tile), and `Object::RunScript` (0x4AA170) runs it
when the object is finished, on the opcode through the 23-entry byte table at
0x4AA814. `script/notes.md` and `skills/crate-makers.md` carry the read.

**Built**: opcodes 20..23, the chain that places (`lib/game/script.ts`);
opcodes 1 and 13, the supply and medical crate with the sergeant's files 05 and
06; opcodes 2 and 14, the medal with file 07; and 4 and 16, the medals taken
back with file 08; and the arrival commands 7, 8 and 9 that 0x4A7730 runs
when a pig reaches its marker's drop point, with files 09 and 10
([../facts/objectives.md](../facts/objectives.md)).

**Still open:**

- **How the drop point's crate and medal are shown**: the 50-frame wait
  `[pickup+0x8D]` before they switch on under a canopy with the camera on
  them (0x464BBD), the settle beat (0x4A7A2E, 0x4A7C72) and the acting pig's
  whistle `Pig::React(14)` (0x4A7CCE). Today they appear at once at the pig's
  feet. The clock hold is [#533](https://github.com/senyaak/pigs-of-worldwar/issues/533).
- **Carriers that cannot finish yet.** Most records of opcodes 1 and 13 sit on a
  BUILDING (PILLBOX, BIG_GUN, TENT_S), a VEHICLE (TANK, AM_TANK) or a spawn
  MARKER, whose command runs when the building is destroyed (0x43F68A), the
  vehicle destroyed (0x49A1BA) or the marker's pig dies (0x468AE5). The remake
  destroys none of the first two and does not run a dead pig's marker command,
  so only the breakable scenery among them drops today (MASHED's bridge, BOOM's
  walls, ARTGUN's dummies). The medal's carriers are the same kinds: the
  markers among them (KEEP's LE_ME, SNAKE's HV_ME, TESTER's four LE_ME) wait
  on the same. [#379](https://github.com/senyaak/pigs-of-worldwar/issues/379).
- **What the made crate and the made medal do not show yet**: its blip on the
  battle map; the follow camera after an ordinary shot, which in the exe
  leaves the crate unwatched with the view stopped dead, and the follow camera
  on a pig, which leaves it for the chase behind that pig
  (`turns/crate-turn-camera.md`); and the beat's one quiet frame outside a
  shot's way (`[game+0x518]` lowered, 0x495435..0x495450)
  ([../facts/objectives.md](../facts/objectives.md)).
- **A crate off the training ground has no command in the exe** (0x4A62B2 needs
  the training flag and a non-zero wait byte); `commandOf` gives every crate
  one. Nothing reads the difference yet but the opcode-13 guard, and only for a
  group waiting on label 0.
