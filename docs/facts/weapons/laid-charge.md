# A laid charge drops from where it is born and lies level, turned with the map

What TNT (37) and skill 38's charge do between the laying clip's event and
lying still. The reading is `weapons/laid-charge-rest.md` in the disasm repo.

- `[exe]` **IT IS BORN IN FRONT OF THE LAYER, AT THE HAND'S HEIGHT, WITH NO
  SPEED.** The shot arm makes it with a charge and a pitch of 0 (0x47B3EC,
  0x47B3F3) at bone 5 + row 2 of 0x4D0EE0, (0, 0, 100) (0x47A07D, 0x47A128),
  as the last draw left the hand: clip 77's keyframe 8 on the half-size
  skeleton puts that **181.3 forward, 10.0 to the side of bone 5's arm and
  77.8 over the bottom of the layer's box** (§ The point,
  `laid-charge-birth.py`) — 181.6 across the ground from the layer's centre,
  outside its box, so it never comes down on its own layer. Its centre is
  there, its box's half-height `b` under it: 64 for TNT (kind 53, 0x4322A2),
  96 for skill 38's (kind 52, 0x432296), halved by 0x405650.
  `LAID_BIRTH` and `laidBirth` in `src/lib/game/laidCharge.ts`, the heights
  through `fromExeY`; `plant` in `src/lib/game/lobs.ts`.
- `[exe]` **IT FALLS STRAIGHT DOWN — OR IS LIFTED, BORN IN THE GROUND.** Gravity
  is on from its birth (row +0x24 = 1, 0x4A8E4B..0x4A8E55), 10 a frame squared
  (`PLAIN_GRAVITY`). TNT's bottom face is born 13.8 over flat ground and
  drops; skill 38's is born 18.2 inside it, and the heightfield's box slot
  lifts it out on its first step (0x40E6D0) — no drop (§ Born with its box in
  the ground). Either way the ground's arm seats it at **(birth x, the ground
  under the birth point, birth z)** for its underside (0x437FC0..0x438048).
  `seat` in `src/lib/game/lobs.ts`.
- `[exe]` **IT STOPS DEAD WHERE IT FIRST TOUCHES**, on flat ground or a slope:
  velocity and spin zeroed (0x4A9EE0), off the world's list (0x4A9E50), so it
  never slides or rolls. On a pig, a box or a crate it stops on top of it,
  where it touched, with no height taken (0x4384DF); nothing goes off. Into
  water slower than 150 a frame it is doused: a splash, a sink, no blast
  (0x437C8C, 0x437CCE). Onto a buried mine's tile it sets the mine off
  (0x437A6E). `stillsOnTouch` in `src/lib/game/laidCharge.ts` (kinds 38, 39,
  52, 53), `layDown` and `stopOnBody` in `src/lib/game/lobs.ts`.
- `[exe]` **IT LIES LEVEL AND UNTURNED.** In the air it wears the layer's yaw
  at a pitch of 0 (0x432371); stilling it calls slot +0x48 with (0, 0, 0)
  (0x437FBD, 0x4384DF), so it lies turned the same way on the map whichever
  way its layer faced. `lobPose` in `src/lib/game/projectilePose.ts`, worn by
  `three/grenades.ts`.
- `[gap]` **A HAND-LAID MINE (35, 36) DOES NOT DROP YET.** It takes the same
  path in the exe (kinds 38, 39, b = 32: born 45.8 over flat ground), but
  `mines.lay` in `src/lib/game/mines.ts` still puts it straight on the ground
  under the hand, so it never comes down on a body or is doused in water.
- `[gap]` **THE MODEL IT IS DRAWN AS.** The exe draws TNT as its row's id
  441, `WE_TNT2`, off the map; the remake draws the hand's `WE_TNT` stood on
  its end (`STAND` in `three/grenades.ts`, a `[play]` ruling) under the pose
  above.

Specs: `unit/laidCharge.spec.ts`, `unit/gaugeFloor.spec.ts`.
