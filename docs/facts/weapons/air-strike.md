# AIR STRIKE

- `[exe]` **58 AIR STRIKE is aimed in the targeting view and fired with one
  press.** Taking it in hand raises the view 34 HOMING MISSILE uses
  ([homing-missile.md](homing-missile.md)) and zeroes the strike's bearing;
  while the view is up PAGE UP and PAGE DOWN (the aim keys) turn the bearing,
  2 on the first frame and 2 more each frame held, up to 64 a frame. The FIRE
  press puts the strike on the bare ground the view looks at — no snap onto a
  pig, so no squeal — turns the pig to face it, closes the view and fires: no
  gauge, no second press. `weapons/fire/airstrike-press.md`, 0x493F93; the
  bearing 0x49633F..0x49642B. `lib/game/targeting.ts`, `lib/game/homingAim.ts`,
  `unit/airStrike.spec.ts`.
- `[exe]` **The pig whistles, and the airship comes at the end of its clip.**
  The ten-frame fuse, then the slot is spent, clip 80 goes on and the pig
  whistles (`P_WHISTL`, volume 90, pitch 100 + rand & 15); when the clip ends
  the airship is sent. `weapons/fire/airstrike-press.md`, 0x469BC9;
  `weapons/fire/hero-five.md`, 0x47CD2D. `lib/game/airStrike.ts`.
- `[exe]` **The airship flies straight in, stops over the target, bombs it and
  flies on out.** It comes in 16384 back along the bearing turned round,
  2048 over the map's highest ground, at 128 a frame, its hull turned onto the
  target every frame and facing `(0x400 − bearing)`; under 2560 of the target
  it loses a 32nd of its speed a frame (never under 16), and inside
  `max(speed + 8, 136)` it stops dead. Hovering, it lets a bomb go every fifth
  frame, five in all, each at half charge on its own yaw and fanned in pitch:
  level backwards, 45° down backwards, straight down, 45° down ahead, level
  ahead, 1056 under its centre; with the fifth away it flies on the way it
  came, gaining a 31st a frame up to 256, climbs 32 a frame once past ±15871,
  leaves thirty-five frames later climbing 64 a frame, and is gone past
  ±31230. The turn is held while it is inbound and while it hovers.
  `objects/airship.md`, the sender 0x470430, the flight 0x49CBE0, the cargo
  arm 0x49B48E. `lib/game/airship.ts`, `lib/game/airships.ts`.
- `[exe]` **Its heights are taken whole, in object units.** The airship's art
  reaches 1017 under its centre and its box 1024 (`objects/vehicle-art.md`,
  `lib/game/hullBody.ts`), and the remake draws objects at the exe's own size
  while its ground stands at half the exe's height
  ([../terrain.md](../terrain.md), `HEIGHT_SCALE`). Halving the 2048 over the
  ceiling, as `fromExeY` does for heights against the ground, would hang the
  hull 7 units over the highest ground; so the 2048, the climbs and the 1056
  drop are the units of the thing they move. `lib/game/airship.ts`.
- `[exe]` **Each bomb is fifty points over 2048, on contact.** Row 2, id 390
  `WE_BOMB`: speed 200, force 2600, five frames of arming and then the
  contact class, no hand-detonate, effect 0x57 (the grenade's fireball) and
  `E_1000P` at pitch 0x5E + rand & 0x20. Nobody owns it. `objects/airship.md`
  § The bombs, 0x4C2080, 0x434115. `lib/game/grenade.ts` (`AIRSHIP_BOMB`).
- `[exe]` **It is heard.** `L_MORT` as each bomb goes (0x49B6BD), and the
  engine drone `EN_BIP` looping on the airship: it fades in from nothing by 4 a
  frame to 80, then follows `min(80, speed + 10)` — ten while it hovers — at a
  pitch of `min(speed/2 + 80, 140)`, and fades by 1 a frame as it leaves.
  `objects/airship.md` § The flight. `audio/battleAudio.ts`.
- `[exe]` **What is drawn**: `AIRSHIP1` and `WE_BOMB` out of the map's own
  archive, every one of the 61 carrying both. `objects/vehicle-art.md`;
  `lib/game/ammo.ts`, `three/airshipArt.ts`, `e2e/002/air-strike.spec.ts`.
- **Not built yet**: the camera seated on the airship and re-seated on the
  third bomb (0x4705D1, 0x49B616), the effect-5 marker at the target
  (senyaak/pigs-disasm#236), and shooting it down (the wreck's crate is #58;
  whether a shot reaches a strike airship, its body out of the physics, is
  unread, `objects/airship.md` § Not read). The camera and the shoot-down
  stay with #57; their read is senyaak/pigs-disasm#267.
