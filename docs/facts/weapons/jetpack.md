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
  takes (`lib/game/waterContact.ts`): slower than 150 or plunging, it is put
  out (`weapons/jetpack-doused.md`, 0x437C8C, 0x437C92). A pack coming down
  from its climb meets the water plunging.
- `[exe]` **Doused, it does not burst**: the water sound and the splash on the
  surface (0x437CF3, 0x437D26), and the pilot lifted 180 and put into FLYING
  with no velocity (0x437D98, 0x437DDE), so it falls from rest from where the
  pack last seated it, into the water, with no landing damage (0x47724B). No
  blast and no end of turn (0x4328C9; no call of 0x494430). `douse`,
  `lib/game/jetpack.ts`.
- `[exe]` **The doused pilot wades ashore and keeps the turn.** The game is in
  WALK AWAY, mode 13: the controls are off (0x49518A), and after five frames
  in the water the pilot makes for the nearest shore by itself (0x470072 →
  0x472DD0), the end-of-turn beat's own swim (`lib/game/walkAway.ts`); with
  no dry tile in reach it drowns and the turn passes (0x4680E0). Ashore, the
  wait passes on one quiet frame (0x4952BC) and the turn goes on in normal
  mode with the camera on the pilot (0x494729). `lib/game/battle/wade.ts`.
- `[exe]` **The turn clock runs while the pilot wades.** Mode 13 holds the
  clock only while `[game+0x4D8]` is up, and `Pig::Shoot` lets that go at the
  launch for skill 50, whose record has no wait and no "watch the hurt"
  (`turns/clock-hold.md`, 0x48FECD..0x48FEE8, 0x479F8C..0x479FAF). If it runs
  out before the pilot is ashore, the swim goes on, the wait asks the end of a
  turn's quiet (`[game+0x518]` up, 0x49004E, 0x4952BC) and the turn passes
  (0x494676 → 0x497760). `runClock`, `lib/game/battle/turnEnd.ts`; the wade
  hands its walk to `endTurnBeat`.
- `[gap]` **What the pilot may do once ashore is not read.** The remake keeps
  its one-blow rule (`lib/game/battle/firing.ts`, play's): nothing more this
  turn. In the exe, 0x494729 puts the skill away and waits in mode 11 for the
  holster when the press flag `[game+0x45D]` is still up (0x494763..0x4947DD,
  `turns/press-flag.md`); whether it is still up for a doused pilot is open
  (senyaak/pigs-disasm#TODO-press-flag), and what normal mode then lets a pig
  that kept its turn use — the press handler 0x493620 and the skill menu — is
  not read (senyaak/pigs-disasm#TODO-second-use).
- `[exe]` **The doused pack sinks 32 a frame for 25 frames** (16 in this
  world, `fromExeY`) and is gone with nothing to show for it: no burst, no
  hit camera, no ground mark (0x435FA8..0x435FF0, 0x4357F9, 0x435975). The
  turn's wait holds for it (0x435F97).
- `[exe]` **Once armed, it bursts on any body it touches**: a pig, a building,
  a vehicle, a prop or a crate sends it to the same burst as a landing — the
  boom, the pilot lifted and thrown, the twenty points, the turn ended
  (`weapons/jetpack.md` § Meeting a box, a building or a pig: the pack's
  contact slot 0x4381F0, a pig at 0x4382D6 and every other body at 0x4382EB →
  0x438330, both to 0x438462). In its first five frames and the four after a
  let-go it is not armed (0x435DC9..0x435DDD), and a body met then does
  nothing. The engine tests the map's boxes and the crates as points and a
  pig at the two bodies' semi-axes end to end, 85 + 17.5
  (`lib/game/bodyTouch.ts`), along the frame's move in `LOB_STEP` pieces.
- `[exe]` **Only the pack touches**: the pilot's body is out of the physics
  for the ride (0x47C877), so a pig sunk into the rider is not met, and the
  pack never meets its own pilot.
- `[exe]` **The touch itself does nothing to what it meets**: a standing pig
  (0x478052 turns kind 47 away), a vehicle (0x49C650), a building (0x4406B0)
  and a crate on the ground take only the blast. A crate still under its
  canopy loses it at the touch and drops (the pickup class's slot 0x4664F0,
  0x4665B1..0x46664E; `lib/game/airDrop.ts`, `touched`).
- `[gap]` **A blast does not set it off yet.** The pack's handler bursts it
  on a combat effect, id 0x41..0x63, in any state (0x4383E6..0x4383F6), but
  whether a blast's sweep reaches a flying pack at all is not read
  (senyaak/pigs-disasm#126), so the engine's bursts pass it by.
- `[gap]` What the physics does to an UNARMED pack that meets a body — slide,
  stop or bounce — is not read (senyaak/pigs-disasm#125); the engine flies it
  on through.
- `[gap]` Not drawn yet: camera mode 0x0A, the pack once let go and its
  trail, the exhaust, the launch puff, and the launch, burst and canopy
  sounds (`docs/todo/b18-level2-dead-skills.md`,
  senyaak/pigs-of-worldwar#53). The canopy is the drop-in's art, and the
  burst draws and sounds as an ordinary grenade's.
