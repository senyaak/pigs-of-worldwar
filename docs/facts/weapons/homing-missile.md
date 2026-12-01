# HOMING MISSILE

Skill 34. No class kit holds it; placed crates hand it over (crate byte 31,
`weapons/reachable.md`). The engine half is `lib/game/targeting.ts` (the
target and the presses), `lib/game/homing.ts` (the flight) and
`lib/game/targetView.ts` (the view); none is wired into the battle yet, so in play the fire key still does not answer it
(senyaak/pigs-of-worldwar#52).

- `[exe]` **Taking it in hand opens a targeting view** — the camera goes up
  over the field (mode 9) and stays up until a target is placed or the
  missile is put away (`weapons/targeting.md`, 0x493C71 and 0x493CFC).
- `[exe]` **The first FIRE press places the target, the second fires.** The
  first press, with the view up, puts the target down where the view looks,
  turns the pig to face it and closes the view (0x4938C0..0x493A47); the next
  press is an ordinary gauge press and its release fires (0x493A8E, 0x493EA3).
- `[exe]` **The target snaps onto a pig** standing strictly within 1024 of
  the point, measured flat — the nearest, a dead one included, a gone one not
  — and becomes that pig's position; with no pig in reach, onto the nearest
  vehicle, building, breakable or pickup the same way (0x497B40). A pig it
  snaps onto squeals (`P_SQUEA1`, volume 90, pitch 120, 0x497F06).
- `[exe]` **The flight:** it leaves along the aim — which, unlike the guided
  missile's, has no 45° floor (`weapons/missiles.md`, 0x46A86D) — and the
  heading at 400 × the charge out of 4096, an ordinary falling shot for
  twelve frames; then gravity comes off and it
  steers onto the target, at most 0x40 of a turn (5.6°) a frame on each axis,
  flying straight at its launch speed (`weapons/missiles.md`, 0x436A2D,
  0x436ADD). The turn is lopsided: from one side it always takes the whole
  0x40 and overshoots, from the other it eases in by 0x40 and 0x20, so it
  weaves onto its line (0x436B90).
- `[exe]` **It bursts** within 512 of the target on every axis, after 250 to
  257 frames of steering, or on touching the ground at any time — forty
  points over 2048, force 3900, effect 0x49 (0x436C80, 0x436C66, 0x437F45,
  0x433182). Into water it goes out without a burst (0x437CBC). It chases
  the POINT, never a pig that has moved.
- `[exe]` **Its burst is row 16**, the guided missile's: effect 0x49 reads the
  same row as 0x48 (`effects/rows.md`, § Row 16), so seven rust smoke jets,
  six puffs and six dark particles, and no fireball
  ([../effects.md](../effects.md)). `HOMING_EFFECT` in `lib/game/effects.ts`.
- `[exe]` **The view itself** — where the camera comes to rest, the cursor
  the pad moves and the point the placing press takes — is the targeting
  view of [../camera.md](../camera.md), built as `lib/game/targetView.ts`.
- `[gap]` **Not built yet** (senyaak/pigs-of-worldwar#52): the battle
  opening the view when 34 comes into the trotters, the renderer taking its
  pose and the pad routed to it while it is up; the presses wired into the
  fire ladder (place, then charge, then fire); the marker the placement
  leaves (effect 5) and the squeal; and the missile on screen: its model,
  trail, launch and burst sounds, and camera mode 0x0A riding it.
- `[gap]` **It meets only the landscape and water**: a building, a vehicle
  or a pig body in its path is flown through; what kind 35 does on such a
  contact is not read (senyaak/pigs-disasm#134).
