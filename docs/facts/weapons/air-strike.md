# AIR STRIKE

59 CLUSTER AIR STRIKE is this with three fire bombs in the hold:
[cluster-air-strike.md](cluster-air-strike.md).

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
  There is no fuse: on the press itself the slot is spent, clip 80 goes on
  and the pig whistles (`P_WHISTL`, volume 90, pitch 100 + rand & 15); when
  the clip ends the airship is sent. `Pig::Fire`'s arm for 58..62, 0x469579,
  calls `Pig::Attack` 0x469610 in the press (57's 0x469554 falls into it), and
  `Pig::Attack` clears the fuse flag first (0x46961B), so the ten frames the
  MEDIC and the SHOCKWAVE wait never run for 57..62; a hurt after the press
  finds no fuse to cancel, the pending-shot flag it clears (0x467BE8,
  [bursts.md](bursts.md)) being already down. `objects/airship.md`
  (senyaak/pigs-disasm#284); `weapons/fire/airstrike-press.md`, 0x469BC9;
  `weapons/fire/hero-five.md`, 0x47CD2D. `lib/game/airStrike.ts`,
  `unit/airStrike.spec.ts`.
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
- `[exe]` **The camera stands beside the target and watches.** When the
  airship is sent the view cuts to a seat 4096 from the target along
  `(−bearing)`, a quarter turn round from the airship's way in and level with
  it, and stands there turning every frame to look straight at the airship
  (mode 1). When the third bomb — the one dropped straight down — is let go,
  it turns to follow that bomb instead, unless something has taken the camera
  off the airship. At that bomb's burst the camera is put on a marker there in
  mode 2, the blast view ([../camera.md](../camera.md)): it stays at the seat,
  looking where it last looked, until a pig walking home or the pig moving
  fastest — one a bomb has thrown — is swung onto and glided toward; with
  nothing moving it holds on the burst. Its probe reaches row 2's 7500, the
  marker leaving `[cam+0x7A]` at 0. The other bombs' bursts do not move it.
  The camera is the turn's again when the turn is handed over.
  `objects/airship-camera.md`, 0x4705AB..0x47064E, 0x4705D1, 0x4705E0,
  0x49B5E1..0x49B616, 0x4341A5..0x434221, 0x4A0250, 0x4A166D;
  `lib/game/strikeCamera.ts`, `lib/game/blastCamera.ts` (`marker`),
  `three/battle/strikeWatch.ts`, `unit/strikeCamera.spec.ts`,
  `e2e/002/air-strike.spec.ts`.
- `[exe]` **The third bomb over water is doused, and the camera goes down with
  it.** Dropped straight down it plunges, so water always douses it, never
  skims it (0x437C92). The douse touches no camera for the bombs: mode 1 stays
  on the bomb and turns down after it as it sinks, 25 frames (0x4A11E0,
  0x435FC5); at the sink's end the camera takes mode 2 on a marker where the
  bomb ended, as after a burst (0x4328C9, 0x4357F9..0x435886). The other
  bombs bursting meanwhile do not move it. `objects/airship-camera.md` § When
  the third bomb comes down on water (senyaak/pigs-disasm#404);
  `lib/game/strikeCamera.ts`, `unit/strikeCamera.spec.ts`.
- `[exe]` **Nothing can hit it.** The skills' airship has its body out of the
  physics from its birth: rounds, blasts and the ground pass through it, it is
  never wrecked, drops no crate, and always flies off past ±31230. The battle's
  own ambient airship is another case: solid, downed by one hit
  ([../ambient-airship.md](../ambient-airship.md)).
  `objects/airship-hits.md`, 0x499EE1, 0x4A8B00; `lib/game/airships.ts`,
  `unit/strikeAirshipHits.spec.ts`.
- `[exe]` **A pig close enough can get into it**, and is left hanging where it was:
  [../airship-boarding.md](../airship-boarding.md).
- `[exe]` **The press leaves the target marker**, effect 5, at the point
  (0x494009, `effects/marker.md`): the one 34's placement leaves
  ([homing-missile.md](homing-missile.md)). `lib/game/targetMarker.ts`.
