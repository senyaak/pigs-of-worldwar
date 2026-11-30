# What a finished object does — its command's action

A map record may carry one command, built at load from fields 14, 15, 16, 25
and 27 (0x4A7130), and it runs when the object is FINISHED: broken, collected,
destroyed, killed (`Object::RunScript`, 0x4AA170). The chain that PLACES what
waits on a signal — CAMP's dummies, bridge and crates, opcodes 20..23 — is
`lib/game/script.ts`; this file is the arms that MAKE something.

- **Opcodes 1 and 13 make a crate at the command's own tile.** The opcode goes
  through the byte table at 0x4AA814: 1 to 0x4AA1BD, 13 to the head 13..18
  share (0x4AA369) and then 0x4AA4C8. Field 15's high byte 0xFF makes CRATE2,
  the health crate, holding field 16's low byte as its points; any other value
  makes CRATE1 with that byte as its contents and field 16 as the count —
  models 0x15 and 0x14, rows 21 and 20 of the name table. The value is a crate
  byte, read through 0x4D9DC8 like a placed crate's (0x4A627E). It goes to
  `tile << 9 − 0x3F00` on each axis, the tile being `(field + 0x4000) >> 9` of
  fields 25 and 27, at the ground's height there (`Map::SampleHeight`,
  0x4AA219). `lib/game/scriptDrop.ts`, `unit/scriptDrop.spec.ts`.
  `script/notes.md`, `skills/crate-makers.md`. `[exe]`

- **Opcode 13 waits for its group; opcode 1 does not.** The head of 13..18 walks
  the live commands and does nothing while another object's waits on the same
  label (0x4AA369..0x4AA393). MASHED's five bridge pieces all wait on 30, so the
  crate comes when the LAST of them goes. `lib/game/script.ts`,
  `e2e/002/objective-drop.spec.ts`. `[exe]`

- **The sergeant remarks on it**: section 4, file 05 (a supply drop), after
  CRATE1; section 5, file 06 (medical supplies), after CRATE2 — one tail for
  both opcodes (0x4AA5EB), its line rolled from 1..8 (`0x43B850(n, 1, 8, 100,
  0)`, 0x43B8EE). `[exe]`

- **A made crate is a record like a placed one.** The remake gives it the type
  and box every shipped CRATE1 (type 67, box counts 4, 3, 3) or CRATE2 (type 68,
  4, 2, 2) carries — 411 and 129 records, no exception — and stands its box on
  the ground, the way the maps author theirs (`objects/placement.md`). The exe
  takes its body off the model. `[measured]`, `e2e/002/objective-drop.spec.ts`
  counts them.

- **Which shipped records carry it** (fields 14 = 1 or 13, over the 61 POGs):
  opcode 13 on MASHED's bridge (38 SUPER TNT), TRENCH's two TENT_S, BHILL's
  BIG_GUN, RUMBLE's HV_ME marker and GENMUD's five (a medical crate of 25);
  opcode 1 on ARTGUN's four dummies, BOOM's ten walls, FINAL's four SW2ARM,
  FJORDS's five PILLBOX, LIBERATE's M1S_WD01 and HV_ME, RUMBLE's SN_ME and
  SUPLINE's five CO_ME. `[measured]`, `e2e/002/objective-drop.spec.ts`
  asserts the list.

- `[gap]` **Only the breakable scenery among those carriers finishes today.** A
  building, a vehicle and a pig dying run their command in the exe (0x43F68A,
  0x49A1BA, 0x468AE5) and not yet here — [#379](https://github.com/senyaak/pigs-of-worldwar/issues/379).

- `[gap]` **Not shown yet**: the camera going to look at the made crate (the
  "just placed" byte it is built with, read by 0x4661A0), the sound and canopy
  of its switch-on (0x466010), the settle beat (0x495420), and the sergeant
  keeping quiet while he is already talking (`0x43BB10() == 3`, 0x4AA5DB) —
  the engine has no speech (`lib/game/battle/state.ts`, `weaponUses`).
  [#378](https://github.com/senyaak/pigs-of-worldwar/issues/378).
