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
- `[exe]` **The ride is watched in camera mode 0x0A, on the pig** (0x47C857),
  and the let-go asks for no other: 5000 from a point 1024 ahead of the pig,
  45° above level and 45° round from straight behind (row 0x0A at 0x4D9564;
  the yaw target at 0x4A457F..0x4A4590, `weapons/missiles.md` § Camera mode
  0x0A). `lib/game/jetCamera.ts`, the `jet` view of `three/chase.ts`; its side
  is the melee view's measured one.
- `[exe]` **While a pig holds 50 it wears `RPACK` on its back**, the 25th model
  of `Chars/WEAPONS.MAD` on the spine (0x4702E9, `weapons/notes.md`), and
  through the ride that is the pack's picture: the flying pack is not drawn
  (0x432557). The canopy takes the back at a let-go (0x4716C0).
  `three/jetpackArt.ts`.
- `[exe]` **The exhaust** hangs 150 below and 100 behind the pack along the
  heading it was launched on, not turning with it: six grey particles a frame
  thrown downward 100 a frame and gone in ten frames, and four dark ones a
  frame that stand and swell for twenty (effects 0x21 and 0x22,
  `effects/jetpack-exhaust.md`). `lib/game/packSmoke.ts`.
- `[exe]` **Each of those particles, and the let-go's puff, is drawn by the
  setter's law**, as a smoke jet's is: `(a1·10 + a2·age/10) × 6000` wide in the
  size unit, 12.5 world units for each of the law's (0x489D01..0x489D16,
  `library/notes.md` § The SIZE unit), so a dark one is 250 across at birth and
  725 at its last frame, a grey one 250 shrinking to 25, the puff 375 at birth,
  against a pig of 320; and each channel `c × 16 × (100 − age) / 256`
  (0x489CD7..0x489D90), the grey 100 of 255 at birth and the dark 31. The colour
  is held at birth's and the fade goes onto the opacity, the remake's one carry
  of the exe's additive fade into its blend ([../effects.md](../effects.md), the
  bazooka's row 1). `lib/game/particleDraw.ts`, `three/moteSprite.ts`.
- `[exe]` **Letting go** puffs five dark particles where the pack was, rising
  faster and faster for twenty frames (effect 6, 0x435C7F); the grey jet stops
  at once and its particles go, while the dark smoke stays on the pack
  (0x435DF8 finishes the first effect parented to it, 0x21); and the pack is
  drawn on its own from then (0x435DE9), as the map's row 435 `RPACK` nose
  along its flight, trailing the rocket's smoke (0x435E1B, effect 0x14).
- `[exe]` **The burst draws as effect 0x52, parameter row 1** — the bazooka's
  near-black cloud and grey jets, not a grenade's fireball (0x434F91,
  `effects/parameters.md`).
- `[gap]` Not built yet: camera mode 2 on the burst (0x434E73..0x434EDE),
  which is 51 SUICIDE's mode (senyaak/pigs-of-worldwar#54), and the launch,
  burst and canopy sounds (senyaak/pigs-of-worldwar#300).
