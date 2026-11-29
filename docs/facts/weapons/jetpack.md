# JETPACK

Skill 50, in the COMMANDO's, the HERO's and both later kits
(`lib/game/kits.ts`), and in crates (byte 51). The engine is
`lib/game/jetpack.ts`; the battle's half is `lib/game/battle/ride.ts`.

- `[exe]` **The press is a shot's.** No gauge — the fire routine hands it the
  full charge (`weapons/fire/gauge.md`, 0x493f25) — so the battle cry and the
  ten-frame fuse come first and the take-off is the fire arm at its end
  (`weapons/jetpack.md`, 0x47C70A). The aim cannot go under 45°
  (`lib/game/aim.ts`).
- `[exe]` **It flies a straight line, weightless, for sixty frames**, from the
  pig's hip and at least 0x100 over the ground: 34 a frame at the start and
  four more every frame along the launch aim and heading (0x436382; row 47
  asks for no gravity at birth, 0x4A8E4B). The pilot sits where the pack is,
  inside ±12288 (0x436412).
- `[exe]` **Then it falls with the pig still on it**, ten a frame squared, until
  it lands — the sixtieth frame turns gravity on (0x436367); it does not end
  the ride (`weapons/jetpack.md`, 0x4AA0D0 is the attach-a-force call). It
  follows from these numbers, not from a reading of its own, that a pack
  climbing at 45° or more for sixty frames usually comes down on the ±12288
  box's edge.
- `[exe]` **The landing:** the pilot is lifted 180 and thrown into the FLYING
  state, and the pack bursts under it for twenty points — radius 1024, force
  2600, effect 0x52 (0x434E48). Using the skill ends the turn
  (`turns/notes.md`, skill 50's record), the turn the burst hands on.
- `[exe]` **A press once the pack has armed lets go** (five frames; 0x435BB3):
  the pig drops under the drop-in's own canopy and comes straight down, and the
  pack turns round, jumps 356 back and flies off at 17 a frame to burst on its
  own (0x435B90). A press while it is still arming does nothing.
- `[exe]` On water the pack skips or is doused by the rule every projectile
  takes (`lib/game/waterContact.ts`); a doused pack does not burst.
- `[gap]` **What a doused pack's pilot does is not read** (`weapons/jetpack.md`,
  § Still open; senyaak/pigs-disasm#119); the battle gives it back to the walk
  where it is.
- `[gap]` **The pack meets only the landscape**: a box, a building or another
  pig is flown through. Its contact with an object or a pig body is not read
  (`weapons/jetpack.md`, § Still open; senyaak/pigs-disasm#118).
- `[gap]` Not drawn yet: camera mode 0x0A, the pack once let go and its
  trail, the exhaust, the launch puff, and the launch, burst and canopy
  sounds (`docs/todo/b18-level2-dead-skills.md`,
  senyaak/pigs-of-worldwar#53). The canopy is the drop-in's art, and the
  burst draws and sounds as an ordinary grenade's.
