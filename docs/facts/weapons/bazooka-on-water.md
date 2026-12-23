# The bazooka's rocket on water

- `[exe]` **It meets the water by its box and is lifted onto it.** At a frame's
  end each corner of its 64 × 128 × 64 box at or under the surface is a contact,
  and the body is put straight up until its deepest corner is 1 to 2 under; its
  centre is 30 to 71 over the water at every contact, so it never travels
  underneath (`weapons/fire/bazooka-after-skim.md` § The box is lifted onto the
  surface, 0x40E6D0, 0x40E875..0x40E8C2). `groundBox` in
  `src/lib/game/boxGround.ts`, `contactLanding` in `src/lib/game/lobs.ts`.
- `[exe]` **A skim is the contact's response and then a kick up of a fifth of
  its speed**, 0x414010 and 0x437ED6..0x437F0B. One that is still heading down
  touches again on the very next frame and is kicked again, until it climbs.
  `intoWater` in `src/lib/game/lobs.ts`, `skipOffWater` in
  `src/lib/game/waterContact.ts`.
- `[exe]` **Between skims only gravity bends its way**, and it flies nose first.
  Each skim takes some 1.5 to 4 a frame off its travel: 497 to 482 over five at
  full charge (§ The next contact).
- `[exe]` **What it touches, it touches lying along the frame before.** The
  update turns the body to the frame's movement after the physics
  (0x4361F2..0x436297), and the next frame's step turns it by its spin before
  the contacts are found (0x4147D0). `Lobbed.axes`, kept by `fly` in
  `src/lib/game/lobs.ts` for every lob whose row turns to its flight.
- `[exe]` **Its spin is its own box's**: a kind whose collider is a box answers a
  torque by `3 / (30·(b² + c²))` of that box's halves (0x4AA8C3..0x4AA931,
  0x4125C0; `movement/box-inertia.md`), the rest by the box every projectile is
  born with. Without the turn and the inertia every skim but the first would
  take nothing off its travel.
- `[gap]` A lob with a box, 59's FIRE BOMB for one, that comes off a pig in the air
  (`src/lib/game/lobPig.ts`) still answers by the birth box:
  senyaak/pigs-of-worldwar#1030.
- `[exe]` **Under 150 in all at a contact it is doused** (0x437C8C): it sinks
  with no blast ([../water.md](../water.md)). Over flat water, fired level from
  200 up, a shot of 125 a frame goes out at its first touch, one of 156 after 5
  skims and one of 187 after 23; from 218 up it reaches the map's edge
  ([lob-map-edge.md](lob-map-edge.md)). A life of 1000 frames ends none.

`unit/bazookaAfterSkim.spec.ts` flies every shot of the note's table;
`unit/contactRoundGround.spec.ts` has the single contact.
