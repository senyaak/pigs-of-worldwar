# A thrown or lobbed thing at the map's edge

- `[exe]` **Past ±15871 on x or z it goes off**, in the air, as it does on land:
  the update of every projectile that is not arming (state 0) or homing (state
  5) cuts each coordinate to a whole number, puts one that is over back on the
  x and z the frame before left it, its height kept, and finishes it
  (0x43600D..0x436162; `weapons/fire/bazooka-after-skim.md` § What ends it).
  15871 and the rest of its unit are inside. It makes no splash over water.
  `overTheEdge` in `src/lib/game/lobs.ts`, `pastEdge` in
  `src/lib/game/roundFlight.ts`.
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
