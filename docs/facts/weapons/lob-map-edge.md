# A thrown or lobbed thing at the map's edge

- `[exe]` **Past ±15871 on x or z it goes off**, in the air, as it does on land:
  the update of every projectile that is not arming (state 0) or homing (state
  5) cuts each coordinate to a whole number, puts one that is over back on the
  x and z the frame before left it, its height kept, and finishes it
  (0x43600D..0x436162; `weapons/fire/bazooka-after-skim.md` § What ends it).
  15871 and the rest of its unit are inside. It makes no splash over water.
  `overTheEdge` in `src/lib/game/lobs.ts`, `pastEdge` in
  `src/lib/game/roundFlight.ts`.
- `[exe]` **One still arming is passed by up to frame arming**, for the state is
  asked (0x43601C) ahead of the switch that ends it (0x43695A): a grenade over
  the line goes off from its fourth frame ([lob-fuse.md](lob-fuse.md)).
- `[exe]` **One still rising goes off there too**: the arm reads the place and
  neither the speed nor the direction (0x436024..0x43610E).
- `[exe]` **A doused one is never finished by it.** The sink comes first and
  returns (0x435F8E..0x43600C), so it goes down where it is, over the line too,
  with no blast.
- `[exe]` **One that touches the ground or the water out there is put back
  first**, by the landscape handler (0x437882..0x4379A5): a skim over the line is
  a skim, and the blast is the next frame's; a contact round that lands goes off
  back inside; a grenade on the ground is held at the line until its fuse.
  `trodden` in `src/lib/game/lobs.ts`.
- `[exe]` **The computer does not plan for it**: its test flight ends past
  −16384..16383 (0x41606C..0x416149), as `src/lib/game/aimFlight.ts` has it.
- `[gap]` The 15 ROCKET ends there without its blast, and nothing ends the 16
  GUIDED MISSILE there: senyaak/pigs-of-worldwar#899. A gun's round is
  [round-life.md](round-life.md)'s.

`unit/lobMapEdge.spec.ts`.
