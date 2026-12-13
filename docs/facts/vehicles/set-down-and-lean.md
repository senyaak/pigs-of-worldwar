# A hull set down on the ground, and its lean

## The hull is set down on the ground; it never falls

`lib/game/hullSetDown.ts`, `lib/game/hullProbes.ts`, `lib/game/drive.ts`;
specs `unit/hullSetDown.spec.ts`, `unit/drive.spec.ts` (R1 off a drop, the
settle frame, the world's edge),
`e2e/002/hull-lean.spec.ts`.

- `[exe]` **Five probes under the hull, and it stands on the highest ground
  under any of them** (`objects/vehicle-collision.md` § Setting the hull down,
  0x49E720). The probes are its centre and the four corners of the lean's patch
  (below), half its depth under its middle, turned by its yaw and lean. The
  least clearance among them is taken off, so the body's middle ends half its
  depth — 96 on every ground kind — above the highest of the five ground
  heights.
- `[exe]` **Nothing limits the move, and nothing refuses it** (§ Does a hull
  fall?). The drive moves x and z (0x49BC3D..0x49BC8C) and the set-down puts
  the hull on its probes in the same frame: no velocity, no fall, no bounce,
  no damage to it or to whoever is inside, and no caller of `Map::IsBlocked`
  in the vehicle class. Driven off a ledge, it is at the bottom on the next
  frame; driven up a hill, it rides up it. The nose and tail can hang over a
  drop or dip into a rise without moving it, since the probes reach only 96
  along a TANK and 176 across it.
- `[exe]` **When**: as it is built, after its four leans (0x49E241); on every
  frame it is driven and nothing solid undid, before that frame's lean
  (0x49E7FC, then 0x49E808); and on every frame of the settle after a stop,
  before that frame's lean (0x49D649, then 0x49D655; `lib/game/battle/lean.ts`).
- `[exe]` **Something solid where it is set down AND LEANED undoes the frame
  too**: the hull's box is tested where it moved to, at the height and lean it
  began with (0x49E7CE), and again once it is set down (0x49E7FC) and leaned
  (0x49E808) — the second test (0x49E82A) is of the box at its new height and
  its new lean. A contact either time puts back its position, its height and
  its rotation, the lean with it (0x49BE25..0x49BEAC). So a hull driven up a
  slope under an overhang, or beside a wall, stops where the frame's lean
  would tip its box into it, not one frame after (`unit/drive.spec.ts`, "R1
  THE SECOND TEST IS OF THE LEANED BOX").
- `[exe]` **…and so does a settle frame's**: after it is set down and leaned,
  the hull is tested again (0x49D679), and a solid contact (0x49D67E) puts back
  its x and z, the height and the rotation it began the frame with
  (0x49D68C..0x49D711). Whether the settle goes on is the lean's answer alone,
  taken before the test (0x49D661) and not put back.
- `[exe]` **The world's edge holds each coordinate on its own**
  (`objects/vehicles.md` § The motion routine, 0x49BC3D..0x49BC8C): the new x
  and the new z are each written back only while inside (−0x3000, 0x3000),
  the line a pig's own feet stop at. A hull driven slantwise into the edge
  runs along it; the turn goes ahead whatever the step does.
- `[exe]` **Whoever is inside goes down or up with it**: the vehicle's
  per-frame seat puts each pig at the hull's position on every axis
  (`objects/getting-inside.md`, 0x49A5F2..0x49A64D). The remake carries the
  pig's height by as much as the hull moved.
- `[measured]` **The record's box stands with its bottom at the probes'
  depth.** Over the 61 shipped POGs, every one of the 21 ground vehicles placed
  on flat ground (12 of them) has its record's box bottom exactly on the
  ground: 96 under the set-down body, which is the probes' depth
  (`e2e/002/hull-lean.spec.ts`, "every shipped hull on flat ground…"). So the
  remake stands the record's box with its bottom there; the placements on a
  slope move as they are built — OASIS's TANK #11 rises 37, #9 sinks 16 (the
  same spec). That box is the remake's footprint only: the hull is drawn at
  the body 96 over its bottom, and its collider is centred on that body, 96
  lower than the record's box ([hull-and-world.md](hull-and-world.md) § The hull against the world).
- `[exe]` **A vehicle's art is drawn at its body's centre, with no offset**
  (`objects/vehicle-art.md`: the draw table 0x44E5E8 entry 1 sends every
  vehicle to 0x45E110, which hands the renderer the body's position, 0x45E122,
  and its own 3×3). The set-down puts that centre 96 over flat ground, so a
  hull stands sunk into the ground by about a quarter of its height: a TANK's
  art, about 394 tall, has its lowest 102 under the ground and its top 291.5
  over it; an AMLAUNCH sinks 96.5, an AM_TANK 95.5, a CARRY 94. It is NOT drawn
  at its box's middle, which stands 96 higher. The barrel hangs from the same
  body (`objects/barrels.md`, attach 0x43E7B0), so the round is still born at
  the drawn muzzle. `lib/game/mountCentre.ts`; specs `unit/mountCentre.spec.ts`,
  `unit/drive.spec.ts` (R1 off a drop: drawn at the body on every driven
  frame), `e2e/002/hull-art.spec.ts` (each kind's art out of the archives, and
  a TANK on OASIS read off the drawn node and on the canvas).
- `[measured]` **No shipped hull touches a solid box once it is built and set
  down**: all 21, built with their four leans and set down, against their
  map's collision world, the other hulls' own boxes and the crates (the same
  spec).
- `[exe]` **The height is written back as a whole number of the exe's
  units**, half a unit of ours: the exe's heights are twice the remake's
  ([space-and-scale.md](../space-and-scale.md), `HEIGHT_SCALE`), so the cut is
  taken through `toExeY` and back through `fromExeY`
  (`objects/vehicle-collision.md` § The contact gather and § Setting the hull
  down): the gather cuts the body's height toward zero (0x49E3EB) and each
  probe's clearance again (0x49E53D), and the set-down takes the least
  clearance off the height cut toward zero (0x49E762, 0x49E767) and writes
  that whole number (0x49E769..0x49E783). So the fraction of where the probes
  ask for it is cut off on the side the hull came from: moved down onto lower
  ground it stops short of it by less than one of the exe's units (half of
  ours), moved up the same, and once there it stays. `wholeSetDown` in
  `lib/game/hullSetDown.ts`; specs `unit/hullSetDown.spec.ts` ("R2 the height
  is written back as a WHOLE number"), `unit/drive.spec.ts`.
- `[exe]` **The ground under each probe is asked at whole x and z**
  (`objects/vehicle-collision.md` § The contact gather): the body's x and z
  are cut toward zero (0x49E3C5, 0x49E410), and each probe's x and z on them
  are cut toward zero again (0x49E50F, 0x49E51D). So a probe whose point
  falls a fraction past the foot of a rise does not stand on it. `probesBody`
  in `lib/game/hullSetDown.ts`; spec `unit/hullSetDown.spec.ts` ("R1 (#518)
  a probe asks the ground at a whole x and z").
- `[exe]` **…and its height is the exe's whole number there**
  (`objects/vehicle-collision.md` § The contact gather): `Map::SampleHeight`
  (0x49E529, `terrain/height.md` § Two triangles, 0x4A5140) with its own
  integer sums, its 16-bit answer sign-extended (0x49E52E), brought back to
  ours through `fromExeY`. The sampler shifts each of its two products down
  before it doubles their sum (0x4A51E9, 0x4A51EC on one triangle, 0x4A5227,
  0x4A523E on the other), two floors of under one stored unit, so a probe
  stands up to 4 of the exe's units (2 of ours) UNDER the drawn plane, never
  over it; at a vertex and on a level tile the two agree. On OASIS the built
  TANK #9 sinks 17 and #11 rises 46.5. `[measured]` No map that places a
  ground vehicle has a vertex past the 16 bits, so the word never wraps there
  (`e2e/002/hull-lean.spec.ts`).
  `setDownGround` in `lib/game/hullSetDown.ts`, the hull's set-down's ground
  as it is built, driven and settled; the lean still asks the plane (below).
  Specs `unit/hullSetDown.spec.ts` ("R1 (#518) the height under a probe is the
  exe's whole number"), `e2e/002/hull-lean.spec.ts`.

## The hull leans with the ground

`lib/game/hullLean.ts`, `lib/game/battle/lean.ts`, drawn by
`three/mountArt.ts`; specs `unit/hullLean.spec.ts`,
`e2e/002/hull-lean.spec.ts`.

- `[exe]` **Four probes under the hull give it a pitch and a roll**
  (`objects/vehicle-collision.md` § Setting the hull down, 0x49E610). They
  stand at the corners of a patch half the hull's size turned a quarter round
  — a TANK's 96 ahead and behind and 176 to each side, half its depth below
  its middle — and ride the hull's own rotation. Their clearances over the
  ground are differenced into a slope along the hull and one across it.
- `[exe]` **Each frame's turn is 64 4096ths of a circle per unit of slope, at
  most 120 on each axis, cut toward zero** (0x4BD588, 0x4BD58C / 0x4BD590,
  0x4AE390). Since the probes lean with the hull, each turn takes off part of
  what is left: the hull settles onto the ground over several frames, about
  ten and a half degrees a frame at most, and a slope under 1/64 never leans
  it at all.
- `[exe]` **It leans four times when it is built** (0x49E200), **on every
  frame it is driven** unless something solid undid the frame (0x49E7A0: the
  lean at 0x49E808 comes after the first test's undo at 0x49E7CE, and the
  second test's undo at 0x49E82A puts it back), and **after it stops, every
  frame until the turn it measures is small** — `a² + b²` under 1000, about 31
  4096ths (0x49D65A). So a hull stopped on a steep slope is left short of
  lying flat on it.
- `[exe]` **The two flyers never lean** (0x49A82C).
- `[gap]` **The lean differences the gather's whole clearances**
  (`objects/vehicle-collision.md` § Setting the hull down, 0x49E626): each is
  asked at whole x and z, over a whole ground, and cut toward zero (0x49E50F,
  0x49E51D, 0x49E52E, 0x49E53D); the remake's lean differences its exact
  plane at the probes' own points (senyaak/pigs-of-worldwar#915).
- `[exe]` **A leaning tank's barrel leans with it, and its round is born at
  the drawn muzzle**: the barrel hangs at the hull's 3×3 times its row and the
  tip is down the barrel's own matrix (`objects/barrels.md`, attach 0x43E7B0,
  the tip 0x43EC90), the lean in both; the round leaves along that leaning
  barrel ([barrels.md](../barrels.md)).
- The remake keeps the lean as a pitch and a roll beside the box's yaw, each
  turn added to its angle, where the exe multiplies its rotation matrix; the
  frame's turn runs on the drive's own clock, `FRAME_SECONDS`, so a hull
  leans as far per unit driven as the original's.
- `[measured]` **Parked, OASIS's tanks lean only a little**: after the four
  build-time leans, two lean 11 4096ths along and 8 across, one 26 across,
  and three not at all, against the remake's ground at `HEIGHT_SCALE` 1
  ([space-and-scale.md](../space-and-scale.md)) — a throwaway script over the
  shipped POGs and `leanAtBuild`. The other shipped vehicles: BAY's AMLAUNCH 25 across, the
  `GEN*` templates' up to 25, SNAKE's two CARRYs none.
