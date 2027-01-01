# SPECIAL OPS

- `[exe]` **57 SPECIAL OPS is an airlift, aimed and fired like the air
  strike.** Taking it in hand raises the targeting view and zeroes the
  bearing, PAGE UP and PAGE DOWN turn the bearing, and one FIRE press puts the
  point down on the bare ground the view looks at, turns the pig to face it,
  closes the view and fires — all of it 58's
  ([air-strike.md](air-strike.md)), the fire switch's one arm for 57..59.
  `weapons/fire/airstrike-press.md`, 0x493F93, 0x49633F; `lib/game/targeting.ts`,
  `lib/game/homingAim.ts`, `unit/specialOps.spec.ts`.
- `[exe]` **At the press the pig whistles and is gone.** `Pig::Fire`'s arm for
  57 plays `P_WHISTL` at 100/100 and runs straight on into `Pig::Attack` — no
  fuse — which spends the slot (the hands empty when it was the last), takes
  the pig out of any building or vehicle it is in with no door, and sends the
  airship with the pig aboard: not drawn, nowhere on the field.
  `objects/airship.md`, 0x469554 → 0x469579, 0x46961B, 0x469B4C..0x469BAC.
  `lib/game/specialOps.ts`, `lib/game/airships.ts` (`carrying`),
  `lib/game/snapshot.ts` (`aboard`), `e2e/002/special-ops.spec.ts`.
- `[exe]` **The airship flies the air strike's flight, and lets the pig go
  instead of bombs.** In, the stop dead over the point, the turn held while it
  is inbound and hovering, and out are 58's. On the fifth hover frame it puts
  the pig with the top of its box 1024 + 32 under the airship's centre — its
  middle its own half-height (160) lower, its feet 160 under that — squealing (`P_SQUEA1`, 90/100),
  facing the hull's own angle, which is the airship's course negated; ten
  frames later the hover ends and it flies on. `objects/airship.md` § Over
  the target, cargo 4 (0x49B05F), 0x49B140, 0x49B190..0x49B1A6, 0x49B268.
  `lib/game/airship.ts`.
- `[exe]` **The pig falls.** Its velocity is set to ten a frame straight down
  and it wears clip 80 until it first touches; the ground takes that contact
  as a throw's — the fall-damage gate of 200, then the flying state and the
  bounce. `objects/airship.md` (0x471640), `movement/falling.md`
  (0x477179 → 0x47724B, 0x477287..0x477299). `lib/game/battle/flight.ts`
  (`airDrop`), `lib/game/locomotion.ts` (`AIRLIFT_DROP`, `Airborne.dropped`).
- `[exe]` **The camera watches the airlift, then rides the pig down.** The
  send seats it beside the target, turned on the airship, as 58's does
  ([air-strike.md](air-strike.md)); when the pig is let go the camera goes onto
  it in mode 0x0A, the jetpack's view, far back, high and 45° round
  (`lib/game/jetCamera.ts`). It is asked for with a cut, which that mode never ends:
  the camera is there at once and then keeps its distance and angle exactly, with no
  glide; only the point it looks at, 1024 ahead of the pig, trails, a third of the way
  a step (0x4A4542, 0x4A0C1F..0x4A0C4F; `frontend/pause-snap-modes.md` § Mode 0x0A).
  `objects/airship-camera.md`, 0x4705D1;
  `objects/airship.md`, 0x49B1B6..0x49B1C5. `lib/game/strikeCamera.ts`,
  `three/battle/watch.ts`, `three/chase.ts` (`jetCut`); specs
  `unit/strikeCamera.spec.ts`, `unit/airliftCamera.spec.ts`.
- `[gap]` **An airship shot down with the pig aboard does not let it go.**
  The airship's destructor, while it still carries a pig, puts it down through
  the same drop as cargo 4's (`turns/clock-hold.md`, 0x499F88); no shot or blast
  reaches the skills' airship (`objects/airship-hits.md`, 0x499EE1), so only
  the ambient airship can be downed. [#510](https://github.com/senyaak/pigs-of-worldwar/issues/510)
