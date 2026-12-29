# What a blast does to a pig, and where the remake is short of it

`e2e/000/proving-bench-lobs.spec.ts` pins each of these as it stands today.

- `[exe]` **A projectile's blast stands on its own centre, each coordinate cut to a
  whole number toward zero — never on the ground under it.** `Projectile::Detonate`
  stores the body's position, made whole by 0x4AE390, as three words of its frame, and
  every effect it builds — the picture, the phantom that hurts and throws, the sound —
  is placed on them; no arm moves them, and 0x43593B is the scorch's ground test after
  the effects (`weapons/fire/blast-push-projectile.md` § Where the blast is centred,
  0x432862..0x4328A8; `weapons/fire/grenade-centre.md`). So a grenade going off in the
  air goes off there, one lying on flat ground 63 over it (its sphere's centre), a laid
  TNT or mine on its box's centre, half its height over its underside, and the SUPER
  GRENADE's ten bullets leave from that same point. `burstPoint` in
  `lib/game/burstPoint.ts`, which every projectile's burst goes through (`lib/game/lobs.ts`,
  `guided.ts`, `homing.ts`, `jetpack.ts`, `bullets.ts`, `mines.ts`);
  `unit/blastCentre.spec.ts`. Where a box-shaped projectile's centre is when it meets
  the ground — its box lifted, `(a/2)·cos φ + (b/2)·sin φ` over it — is not built: the
  missiles, the 15 ROCKET and the pack put their centre on the ground there
  ([#847](https://github.com/senyaak/pigs-of-worldwar/issues/847)).

- `[exe]` **The damage falls off over the row's radius + the struck body's own corner
  radius − 512, cut to a whole number** (`weapons/fire/blast-range-and-rim.md`,
  0x48CC40..0x48CC4F). Whole inside 512 units, then down in a line to a quarter at 512
  and that divisor. A pig's corner radius is 195.96, that of the box it is given,
  160 × 320 × 160 (0x466F19, 0x4056E2; `lib/game/pigBox.ts`): 707 for a grenade, its
  quarter at 1219. The distance and what the hit loses are cut to whole numbers as well
  (0x48CC2A, 0x48CC5D). `blastReach` and `blastFalloff` in `lib/game/grenade.ts`;
  `unit/reach.spec.ts` pins the points at a distance.
- `[exe]` **So the bigger the body, the more the same blast takes off it at the same
  distance.** The corner radius is √(a² + b² + c²) over the half-extents of the box it
  is caught by (`falloffRange`, `lib/game/grenade.ts`). A grenade 1024 from the middle,
  its thirty points at the core: 13 off a pig, 15 a dummy, 16 a tent (`TENT_S`), 16.8 a
  wall, 17 a `TANK`, 18 a `CARRY`, 20 a `PILLBOX`, 21 a `BIG_GUN`; a crate or a drum by
  its own size too ([pickup-damage.md](../pickup-damage.md)). `unit/blastBodySize.spec.ts`.
  `[gap]` A disguised pig's decoy is still measured as the pig
  ([#1289](https://github.com/senyaak/pigs-of-worldwar/issues/1289)).
  `[gap]` A `TANK` and an `AM_TANK` are measured by their kind's box, not their
  record's: a grenade falls off over 956 on a placed `TANK` where the exe has 931
  ([#1870](https://github.com/senyaak/pigs-of-worldwar/issues/1870)).
- `[exe]` **Blast points are cut to whole points, not rounded, off a pig, a building and
  a vehicle** (`weapons/fire/blast-range-and-rim.md`, 0x477C4A; the heal the same,
  0x47790A; `objects/buildings.md`, 0x4406F4; `objects/vehicle-wreck.md`, 0x49C69E). **A
  breakable takes the fraction too** (`damage/dummy.md`, 0x48EB2E..0x48EB36): a share
  under a point is taken with no number (0x48D9B6), so any of it at all breaks a dummy.
  A number of whole points floats over a target, its stand or the dummy only
  (0x48D9C2..0x48D9D4, 0x48DA4B). `[gap]` Here it floats over a building set's pieces
  instead ([#1341](https://github.com/senyaak/pigs-of-worldwar/issues/1341)).
  `pointsAt` and `shareOf` in `lib/game/blast.ts`.
- `[exe]` **A blast catches a pig in a square round the burst**, its sides along the
  world's axes, 80 past the row's radius: 1104 for a grenade along x and along z, where
  it still deals eleven of its thirty, and up to 1561 on a diagonal
  (`movement/box-sphere.md` § What the player sees, 0x404200). The sweep has no test of
  distance but that of its sphere against the body's own collider (0x40A0D1), and a
  pig's is a box 160 × 320 × 160 that never turns (0x466F19, 0x4065FA). Every edge is
  strict. `catches` and `catchesPig`, `lib/game/blastCatch.ts`; `unit/blastCatch.spec.ts`.
  - A hull, a building, a breakable and a missile in flight are caught the same way
    round their own box, turned as it stands; a ball nearer than the two radii together
    (0x408D60); a bullet or a dart never (0x4087B0).
  - Nothing is caught past the burst's own 2048 cell of the map's grid and the eight
    round it (0x4A75B0, 0x40686D..0x4068C2; `lib/game/filingGrid.ts`): it cuts the far
    side of a 2048 blast, by where in its cell the burst falls. A blast off the grid
    catches nothing (0x406B01).
  - `[gap]` Past the falloff's end, inside the square, the remake does nothing to what
    it caught: the exe's pull, heal and gas there are #865.
- `[exe]` **A blast's throw has no core.** It falls off from the burst itself, as
  1 − 3d/4R over the row's radius, d to the body's centre (`weapons/fire/phantom-sweep.md`,
  0x40A500; `weapons/fire/blast-push-projectile.md`, 0x40A726..0x40A7D5): a grenade
  throws a pig 133.5 from it at 78.2, and one 1103 out at 16.7, where the damage is
  still whole at the first. The damage's 512 of full points is not in it. A pig, a
  corpse and a projectile in flight run the same law (`sweepFalloff`,
  `lib/game/blastPush.ts`); the pig's distance is the one its damage is measured on.
- `[exe]` **The cluster's bomblet bursts over 1024 and throws with 1300** (row 0x4C2030
  + 33·40, +0x04 at 0x4C255C, +0x08 at 0x4C2560; `weapons/cluster.md` § The bomblet).
- `[exe]` **A trodden anti-personnel tile throws two-thirds as hard as a plain one.**
  Row 41, the anti-personnel tile's, carries a force of 2600 where row 40, the plain
  tile's, carries 3900 (`weapons/mines/tripped-rows.md`, 0x4C26A0, 0x4C2678); both do
  2560 of damage. The destructor arm reads the force off the row by the projectile's
  kind (0x433D52), and the tread picks row 41 on bit 15 of the tile's word
  (`weapons/mines/tread.md`, 0x46C08D), which a 36's plant sets, a 35's clears
  (`weapons/mines/set-mine.md`, 0x4A6F48, 0x4A6F57), and the map's file may carry. A
  laid mine refused its tile throws with 3900 either way: rows 38 and 39 both carry it
  (`weapons/mines/laying.md`, 0x4C2628, 0x4C2650). `MINE_FORCE` and
  `TRODDEN_AP_FORCE` in `lib/game/trippedMine.ts`; `e2e/000/proving-bench-mines.spec.ts`
  pins them. `[measured]` No tile of the 61 shipped PMGs has bit 15 set, by a
  throwaway count over the files, and no generated mine is an anti-personnel one
  ([../generated-level.md](../generated-level.md)), so every anti-personnel tile a
  player meets is one a 36 planted.
- `[exe]` **A blast throws a pig up at twice its push, whatever the bearing.** The push
  is M = F(1 − 3d/4R) (above); across, it runs along the bearing from the burst to the
  body's centre, M times that unit line; up, it is a flat 2M, the direction's own
  vertical replaced, not doubled — unless a body bit that nothing sets is up
  (`weapons/fire/blast-push-projectile.md` § The push, 0x40A500, 0x40A82A). So a pig
  beside the burst, under it or straight above it is thrown up alike, never down, and a
  burst on the body's centre throws it straight up. The same routine pushes a
  projectile. `blastPush` in `lib/game/blastPush.ts`, `blastThrow` in
  `lib/game/blast.ts`; `unit/blast.spec.ts` and the benches pin it, and
  `e2e/002/mines.spec.ts` in the running battle: a pig on the middle of a mine's
  tile has the burst straight under it, goes up, and is still over its spot at the
  top of the flight. It replaces the
  remake's stand-in, the 45° knock past the pig's footprint and straight up or down
  inside it (#223).
- `[exe]` **A contact round goes off on a body it touches**, unless that body is a
  projectile or an effect (`weapons/cluster.md`, 0x438462). It touches a pig with its
  own kind's collider, a box of 64 × 128 × 64 for the bazooka's rocket and the mortar's
  shell (0x4322A2), against the pig's box ([shell-contacts.md](shell-contacts.md)), and
  the burst is where it touched (`lib/game/bodyTouch.ts`).
- `[exe]` **Only once it is armed**: a row with arming frames is in state 0 for them,
  and 0x438462 takes state 2 alone (`weapons/cluster.md`, 0x43200C). The mortar's
  sub-shell goes through a pig in its first frame, and the state a frame's touch
  finds is the one the frame before left ([lob-fuse.md](lob-fuse.md)).
- `[exe]` **Not its own thrower at launch.** Every fire arm takes the firer's body out
  of the world for a ten-frame hold (`weapons/fire/blast-third-pass-phantom-sphere.md`,
  0x46D18F; the mortar 0x47ADB9, the bazooka 0x47AE75, the airbursts 0x47AF31, the
  grenade family 0x47B1CD), and after it a round coming back down meets its thrower
  like any pig (`weapons/missiles.md`, 0x47AFED). The round's own first contact ends
  the hold early (0x43828C), a skip off water too ([lob-pig.md](lob-pig.md)).
- `[exe]` **A body hidden from the burst twice over is neither hurt nor thrown.** Before
  the sweep queues a body's contact it casts two lines to the body's centre, from the
  burst and from 128 above it; both cut, the body is passed over
  (`weapons/fire/blast-sight-rays.md`, 0x40A125..0x40A274, −128.0 at 0x4BC130). A line is
  cut by the ground where it rises over it, when the blast's sphere reaches the ground,
  and by a box the sphere reaches — a building, a ground vehicle, a wall piece, a tree
  — but never by a pig, a crate, the airship or PP1, or the eight turning props WIN_SH,
  WIN_SV, WIND2H, WIND2V, PIST, SWILL1, SWILL2 and RADAR1 (`[obj+0x29]` 0, read at
  0x40A19E and 0x40A233). The ground is asked by the segment walk 0x40C010 → 0x40B980,
  which looks at it only at the 512 cells' edges and the line's end
  (`movement/heightfield-segment.md`, `movement/heightfield-segment.py`): a line that
  dips under a crest between two edges, above the ground at both, is not cut; a line
  from a burst on or under the ground is cut over the burst's own cell, or by ground it
  meets after it has been seen above the surface at an edge, and otherwise the upper
  line decides (`lib/game/groundSegment.ts`). The gases and
  the heal skip the lines (`[ph+0x52]`, 0x40A12B). Pigs, corpses, dummies, buildings,
  hulls and every projectile the sweep reaches are gated alike (`lib/game/blastSight.ts`,
  `lib/game/blast.ts`, `lib/game/blastSweep.ts`); the boxes are the collision world's,
  the shapes the remake gives them.
- `[exe]` **A grenade lying about or in the air cuts a blast's line, erratically.**
  Every projectile whose collider is a ball of 64 — the grenades, the gas canisters,
  the medicine ball (kinds 23..32, 37) and the pillbox's flame round (45) — is in the
  blast's list when it is nearer than the two radii together, and is asked through the
  sphere's slot 0x408FC0 whatever its owner's `[+0x29]` (0x40A19C, 0x40A231;
  `weapons/fire/blast-sight-rays.md` § What each shape answers). Never the fire-rain
  droplets or the bomblet (`[body+0x44] & 2`), one the water doused, or any going off
  in the same frame, the blast's own included: the world step deletes a projectile in
  the pass that runs its `Detonate` (0x4A8985..0x4A899F), and every blast sweeps later,
  at its own first update (`effects/child-first-update.md`). The
  slot normalises the line with the table root 0x417E90, so a ball is blind at its
  centre, shrinks to a ring or swells past its rim with the line's length, and from
  about 750 along cuts nothing for some lengths (`movement/sphere-point.md`; a defect,
  [../exe-fixes.md](../exe-fixes.md)). `lib/game/spherePoint.ts`,
  `lib/game/blastSight.ts`, the lobs' and the rounds' `spheres`.
