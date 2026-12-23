# A laid charge drops from where it is born and lies level, turned with the map

What a MINE (35), an AP MINE (36), TNT (37) and skill 38's charge do between
the laying clip's event and lying still, and what an explosion does to one lying
there. The reading is `weapons/laid-charge-rest.md` in the disasm repo. What a
mine at rest does at the turn's end is in [../terrain.md](../terrain.md) and
[tripped-mine.md](tripped-mine.md).

- `[exe]` **IT IS BORN IN FRONT OF THE LAYER, AT THE HAND'S HEIGHT, WITH NO
  SPEED.** The shot arm makes it with a charge and a pitch of 0 (0x47B3EC,
  0x47B3F3; the mines' 0x47B336, 0x47B33D) at bone 5 + row 2 of 0x4D0EE0, (0, 0, 100) (0x47A07D, 0x47A128),
  as the last draw left the hand: clip 77's keyframe 8 on the half-size
  skeleton puts that **181.3 forward, 10.0 to the side of bone 5's arm and
  77.8 over the bottom of the layer's box** (§ The point,
  `laid-charge-birth.py`) — 181.6 across the ground from the layer's centre,
  outside its box, so it never comes down on its own layer. Its centre is
  there, its box's half-height `b` under it: 32 for the mines (kinds 38 and 39,
  0x432226), 64 for TNT (kind 53, 0x4322A2), 96 for skill 38's (kind 52, 0x432296), halved by 0x405650.
  `LAID_BIRTH` and `laidBirth` in `src/lib/game/laidCharge.ts`; `plant` in
  `src/lib/game/lobs.ts`.
- `[exe]` **IT FALLS STRAIGHT DOWN — OR IS LIFTED, BORN IN THE GROUND.** Gravity
  is on from its birth (row +0x24 = 1, 0x4A8E4B..0x4A8E55), 10 a frame squared
  (`PLAIN_GRAVITY`). A mine's bottom face is born 45.8 over flat ground, TNT's
  13.8, and they drop; skill 38's is born 18.2 inside it, and the heightfield's box slot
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
- `[exe]` **NOTHING MOVES IT WITH WHAT IT LIES ON.** Off the world's list
  (0x4A9E50), one stilled on a pig or a crate stays where it was stilled when
  that walks off or is gone, hanging there. A mine more than 0x20 over the
  ground at the turn's end cannot plant and blows (0x436F25..0x436F4D).
- `[exe]` **A MINE ARMS FROM ITS BIRTH, THE FALL AMONG ITS 25 FRAMES, AND ONCE**:
  the click, then the "!" (0x436961, 0x43699D). It is never parked on its layer
  as a TNT is (0x47B2C8..0x47B3AC), and one the water douses never arms: the
  sinking update returns ahead of the state machine (0x435F8E..0x43600C).
  From the hand to its rest it is a lob; at rest it is `src/lib/game/mines.ts`'s
  (`put`), under the same name.
- `[exe]` **ONE THAT COMES DOWN IN THE WAIT AT THE TURN'S END IS PLANTED OR
  REFUSED IN THAT WAIT** (0x4952B7 → 0x436E40): one still falling as the turn
  ended, or an AP MINE the wait's explosions threw. `bedLateMines` in
  `src/lib/game/battle/turnEnd.ts`.
- `[exe]` **WITH THE OLDEST AT REST THE PASS DOES NOT WAIT FOR THE OTHERS.** The
  test in front of it asks every projectile whether it has parked, but only the
  oldest one's body whether it lies still (0x436DD0, 0x436E02;
  `turns/aftermath.md` § `0x436DD0`). One still falling, more than 0x20 over the
  ground, is refused where it is (0x436F25..0x436F4D): the click, a countdown in
  place of its "!" (0x437596..0x4375A7), and it goes off 27 to 34 frames after,
  in the air or where it has come down; in water it sinks under the figure it
  had, with no blast. It takes a MINE SHELL burst about 1,650 or more over the
  ground (`weapons/mine-shell-plant-race.py`), or an AP MINE thrown while an
  older mine lies. The pass takes the mines in the order they were made
  (0x43219C..0x4321AC). `src/lib/game/battle/plantPass.ts`,
  `src/lib/game/fallingMine.ts`; `unit/fallingMine.spec.ts`.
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
  at 512 carries it 8164 in 58 frames. An AP MINE is thrown the same: a GRENADE
  lying 256, 512 and 1024 from it carries it 2095, 1243 and 216, in 30, 23 and
  10 frames, and it does not click again. `shoveLob` and `chargeCentre` in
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
- `[gap]` **AN AP MINE ALREADY REFUSED ITS TILE IS NOT THROWN.** Its fuse
  running (state 1, 0x43759D), it is a kind 39 on the map's grid still, and a
  blast's sweep would throw it as above; the remake counts it down where it
  lies (`src/lib/game/trippedMine.ts`).
- `[exe]` **TNT IS DRAWN AS ITS ROW'S ID 441, `WE_TNT2`, OFF THE MAP**, as it
  lies under the pose above ([projectile-models.md](projectile-models.md)).
- `[gap]` **SKILL 38'S CHARGE IS STILL DRAWN AS THE HAND'S `WE_BANG`, STOOD
  ON ITS END** (`STAND` in `three/lobSeat.ts`, a `[play]` ruling made for
  TNT); its row's id is 440, which the name table gives as `WE_BANG`
  (`objects/name-table.md`) (senyaak/pigs-of-worldwar#1473).

Specs: `unit/laidCharge.spec.ts`, `unit/laidMineFall.spec.ts`,
`unit/chargeThrow.spec.ts`, `unit/gaugeFloor.spec.ts`.
