# A laid charge drops from where it is born and lies level, turned with the map

What TNT (37) and skill 38's charge do between the laying clip's event and
lying still, and what an explosion does to one lying there. The reading is
`weapons/laid-charge-rest.md` in the disasm repo.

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
  `LAID_BIRTH` and `laidBirth` in `src/lib/game/laidCharge.ts`; `plant` in
  `src/lib/game/lobs.ts`.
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
  where its own box touched it, with no height taken (0x4384DF), so one coming
  down within 32 of a wall's side stays on its edge; nothing goes off. Into
  water slower than 150 a frame it is doused: a splash, a sink, no blast
  (0x437C8C, 0x437CCE). Onto a buried mine's tile it sets the mine off
  (0x437A6E). `stillsOnTouch` in `src/lib/game/laidCharge.ts` (kinds 38, 39,
  52, 53), `layDown` and `stopOnBody` in `src/lib/game/lobs.ts`.
- `[exe]` **IT LIES LEVEL AND UNTURNED.** In the air it wears the layer's yaw
  at a pitch of 0 (0x432371); stilling it calls slot +0x48 with (0, 0, 0)
  (0x437FBD, 0x4384DF), so it lies turned the same way on the map whichever
  way its layer faced. `lobPose` in `src/lib/game/projectilePose.ts`, worn by
  `three/grenades.ts`.
- `[exe]` **AN EXPLOSION THROWS IT, AND IT LIES STILL AGAIN WHERE IT COMES
  DOWN.** Lying still it is off the world's list but still on the map's grid,
  so a blast's sweep finds it: every phantom but a gas's wakes it and adds its
  push, `F · (1 − 3d / 4R)` across along the bearing and twice that up, over
  the mass 30 (0x40A2FA..0x40A309, 0x40A500, 0x4321D7;
  `weapons/fire/blast-push-projectile.md` § A resting AP MINE, TNT or skill
  38's charge, `weapons/laid-charge-rest.md` § After it rests). Its body is
  its box's centre, `b` over the ground. It flies under its gravity, level as
  it lay (the push adds no spin, 0x40A3B8), and the same arms still it where
  it comes down. Its fuse runs on through the flight, and nothing sets it
  off. A GRENADE bursting 512 from a TNT, level with its centre, throws it
  108.3 up and 54.2 across a frame, and it lands 23 frames later; TNT on TNT
  at 512 carries it 8164 in 58 frames. `shoveLob` and `chargeCentre` in
  `src/lib/game/shellShove.ts` and `src/lib/game/laidCharge.ts`.
- `[exe]` **THROWN ONTO WATER, IT SINKS.** It always comes down steeper than
  it travels, and the water arm douses a plunging contact whatever its speed
  (0x437C92): a splash, a sink, no blast. One that came in grazing at 150 or
  more — only from a throw that lands well above where it began — skims
  (0x437E5D) and then falls into the same landing code, stilled on the water
  as on dry ground (0x437F10, 0x437FA5; § A thrown charge coming down on
  water). `seat` in `src/lib/game/lobs.ts`.
- `[exe]` **THE PLAIN MINE IS NEVER MOVED**: kind 38 carries the bit the
  sweep skips (0x432307, 0x40A11B; `BLAST_PROOF` in
  `src/lib/game/blastSweep.ts`).
- `[gap]` **A HAND-LAID MINE (35, 36) DOES NOT DROP YET.** It takes the same
  path in the exe (kinds 38, 39, b = 32: born 45.8 over flat ground), but
  `mines.lay` in `src/lib/game/mines.ts` still puts it straight on the ground
  under the hand, so it never comes down on a body or is doused in water,
  and an explosion does not throw an AP MINE: #758.
- `[exe]` **TNT IS DRAWN AS ITS ROW'S ID 441, `WE_TNT2`, OFF THE MAP**, as it
  lies under the pose above ([projectile-models.md](projectile-models.md)).
- `[gap]` **SKILL 38'S CHARGE IS STILL DRAWN AS THE HAND'S `WE_BANG`, STOOD
  ON ITS END** (`STAND` in `three/lobSeat.ts`, a `[play]` ruling made for
  TNT); its row's id is 440, which the name table gives as `WE_BANG`
  (`objects/name-table.md`) (senyaak/pigs-of-worldwar#1473).

Specs: `unit/laidCharge.spec.ts`, `unit/chargeThrow.spec.ts`, `unit/gaugeFloor.spec.ts`.
