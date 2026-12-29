# CLUSTER AIR STRIKE

59 is [58 AIR STRIKE](air-strike.md) with one argument different: the same
press, whistle, clip, airship, flight, drone and camera seat, and three fire
bombs in the hold instead of five bombs. The HERO carries it, and the airship's
wreck, ICE's and RUMBLE's crates and the generated level's hand it out
([reachable.md](reachable.md)).

- `[exe]` **The same call, cargo 2.** The targeting view, the PAGE keys'
  bearing and the one press that places and fires are 57..59's alike (byte
  map 0x493DC4, the fire switch's arm 0x493F93, 0x49633F;
  `weapons/fire/airstrike-press.md`), and so is `Pig::Attack`'s arm 0x469BC9:
  the slot spent, clip 80, the whistle. At the clip's end the dispatcher's
  arm for 59, 0x47CD59, sends the airship with `0x470430(5, 2)` where 58's
  0x47CD2D pushes `(5, 1)` (`weapons/fire/hero-five.md`).
  `lib/game/airStrike.ts` (`STRIKE_CARGO`), `lib/game/targeting.ts`,
  `unit/clusterAirStrike.spec.ts`.
- `[exe]` **Over the target it lets three fire bombs go.** Cargo 2's arm of the
  over-target routine, 0x49B286, is cargo 1's with four numbers apart: one
  bomb every fifth hover frame while fewer than THREE are away (0x49B2BB), row
  391 `WE_FIRB` (0x49B3A1), aimed `((n − 3) << 9) & 0xFFF` — 45°
  down backwards, straight down, 45° down forwards, the middle three of 58's
  five (0x49B35C..0x49B376) — on the airship's yaw, at half charge, from the
  same point 1056 under its centre; at hover count 15 the hover is cut short
  and the speed given back (0x49B286..0x49B29F), so it hovers seventeen
  frames to 58's twenty-seven. Each drop is `L_MORT`, the same call as 58's
  (0x49B489 → 0x49B693 → 0x49B6BD). `objects/airship.md` § Over the target;
  `lib/game/airship.ts` (`BOMB_LOADS`), `lib/game/airships.ts`.
- `[exe]` **A fire bomb bursts in the AIR, with a bang and no blast, into four
  burning droplets.** Row 3 at 0x4C20A8: speed 200, three frames of arming,
  a fuse of five, timed, no hand-detonate, the 409/409 material;
  so it bursts 10 + (rand & 7) frames after it is let go ([lob-fuse.md](lob-fuse.md)). Its destructor
  0x434248 plays `E_1000P` at 100, pitch 0x54 + (rand & 0x20)
  (0x43425C..0x434270), spawns no effect, takes nothing off anybody and
  throws nobody, and lets go four fire-rain droplets
  ([fire-rain-droplet.md](fire-rain-droplet.md)): three at aim 0x3E8 a third
  of a turn apart off its own yaw (0, 0x555, 0xAAA, 0x434342) and one
  straight up (aim 0x400, yaw 0, 0x4343EA), at full charge, each made 40
  higher than the one before, all nobody's. Three bombs, TWELVE fires
  (`weapons/fire/on-hit-body-switch.md`, senyaak/pigs-disasm#319;
  `objects/airship.md` § The bombs). `lib/game/grenade.ts` (`FIRE_BOMB`,
  `blastless`), `lib/game/lobs.ts`, `audio/battle.ts` (`fireBombBurst`).
- `[exe]` **What is drawn**: `WE_FIRB` out of the map's own archive, which all
  61 carry (measured, `e2e/002/air-strike.spec.ts`); the droplets draw only
  their flame. `lib/game/ammo.ts`.
- `[exe]` **The camera goes down with the second bomb, then up with a
  droplet.** The cargo arm hands the camera the bomb it makes with
  one already away — the second, straight down — if the camera is still on
  this airship (0x49B3DB..0x49B40C), the mode untouched. When that bomb
  bursts, its destructor, the camera being on it, hands the camera the
  upright droplet and sets mode 1 (0x43447C..0x4344AE): the camera stays at
  its seat and turns to follow the droplet up and down. The droplet's
  destructor is the common tail, so when it burns out or ends on what it
  touches the camera holds on a marker where it ended, mode 2
  (0x4357F9..0x435886), as after 58's third bomb. `objects/airship-camera.md`;
  `lib/game/strikeCamera.ts`.
- `[gap]` **A fire bomb that reaches the ground before it bursts.** Its
  collider is a box, 64 × 128 × 64 (0x4322A2,
  `weapons/fire/collider-by-kind.md`), the only timed lob with one; let go
  less than about a thousand units over the ground it lands before its fuse
  is out, and how a box meets the ground and the water is not built for a lob
  — it falls on through and bursts where its fuse finds it
  ([#921](https://github.com/senyaak/pigs-of-worldwar/issues/921)).
  `lib/game/lobs.ts`, `land`.
