# Vehicles

A TANK, CARRY or AMLAUNCH a pig drives: how fast it drives, what its hull is
against the map, how it stands on and leans with the ground, the carrier's
EJECT, what water does to one, and how one is broken. `lib/game/hullBody.ts`,
`lib/game/drive.ts`, `lib/game/battle/hull.ts`; spec `unit/drive.spec.ts`.

A player meets one on three campaign maps: six TANKs on OASIS, two CARRYs on
SNAKE, one AMLAUNCH on BAY (`lib/game/vehicles.ts`, measured over the 61
shipped POGs).

## How fast it drives

`driveRequest`, `drivesWet` and `driveStep` in `lib/game/drive.ts`; spec
`unit/drive.spec.ts` ("THE SPEEDS").

- `[exe]` **The walk keys drive the hull**: `Pig::Walk` and `Pig::Turn` hand a
  driver's request to the hull's own slots before any of the pig's arithmetic
  (`objects/vehicles.md` § Where the input reaches it, 0x46AA48, 0x46AF4C). So
  a pig's class and its wounds do not change a hull's speed.
- `[exe]` **In world units a frame** (`objects/vehicles.md` § The speeds):

  | | forward | back | on water |
  | - | - | - | - |
  | TANK, AM_TANK | 32 | 16 | 16 / 8 |
  | AMLAUNCH, CARRY, BOAT | 64 | 32 | 32 / 16 |

  The keys ask for 64 (0x492BCC), and backwards the pig's own cap of −32
  (0x46AA1A); a TANK's or AM_TANK's drive slot halves it (0x49B7C5), and water
  halves any kind's again (0x49B97C..0x49B991). The motion routine moves a
  level hull exactly that far along its heading, with no scale or
  acceleration (0x49BB04..0x49BC0C); a leaning one less (below). A frame
  is `FRAME_SECONDS` ([time.md](time.md)), so a TANK drives 800 a second and
  a CARRY 1600.
- `[exe]` **The water it asks about is the tile under the hull's centre**,
  where the hull stood before the frame's turn (`objects/hull-step.md`
  § The probe, 0x49B7DE..0x49B8E5): the drive slot takes the hull's nose, one
  unit long and leaning with it, cuts each of its x and z toward zero
  (0x4AE390) and adds them to the hull's position cut toward zero, each
  coordinate falling back to the hull's own past the world's edge. A part of
  a one-unit nose cuts to 0 unless it is exactly ±1, so the probe is the
  hull's own whole position, one unit off it only when the hull faces exactly
  along a world axis unpitched. A hull slows on the frame its centre is on
  water, not before. It halves on type 4 or 0xB under the water bit with
  `IsInWater` agreeing (0x49B949..0x49B991) — `TerrainQuery.isWater`'s three
  questions ([terrain.md](terrain.md)). `drivesWet` in `lib/game/drive.ts`;
  spec `unit/drive.spec.ts` ("R1 (#549)").
- `[exe]` **Let go of the key and it stops dead**: the motion register and its
  magnitudes are cleared at the end of every frame (0x49DF1B..0x49DF47), so a
  request lasts one frame. No momentum.
- `[exe]` **Against a pig on foot**, a TANK is about three fifths of a grunt's
  52 a frame and a CARRY a quarter again (64): 480 and 960 a second against
  the grunt's 780 ([time.md](time.md)).
- `[exe]` **A driven hull's x and z are whole numbers**: the new x is the
  old x cut toward zero plus the step's x cut toward zero, and the z the same
  (`objects/vehicles.md` § The motion routine, 0x49BC0C; every cut by
  0x4AE390, which truncates, at 0x49BBF9..0x49BC36), and the world's edge is
  asked of that whole number. So a slow slant loses each frame's fractions: a
  step of 2.9 along x moves it 2, one of −2.9 moves it −2, and a sideways
  step under 1 never moves it at all. A frame that only turns leaves x and z
  as they were. `wholeStep` in `lib/game/drive.ts`; spec `unit/drive.spec.ts`
  ("R1 R2 A HULL'S x, z AND HEIGHT ARE WHOLE NUMBERS").
- `[exe]` **A leaning hull covers less ground.** The step is the request
  through the hull's rotation, the one its leans write too
  (`objects/hull-step.md` § The step, 0x49BB76, 0x49BBBC;
  `objects/vehicles.md` § The motion routine, 0x49BB04..0x49BBBC, the
  rotation copied at 0x49BB31..0x49BB40; `objects/vehicle-collision.md`
  § The box turns with the hull, 0x4A83EE, 0x4A850E), and only its x and z
  are kept. The rotation is handed over transposed (0x404E80 at 0x49BB76),
  so the step follows the rotation's first row rather than the hull's own
  length (`objects/getting-inside.md` reads the same pair the same way). A
  TANK pitched 10° heading along the world's x covers `32·cos 10°`, about
  31.5, a frame, 31 once cut whole (`objects/hull-step.md` § The step on
  each heading); heading along the world's z its pitch leaves the step whole
  and its roll ψ shortens it to `v·cos ψ`; between the two the lean shortens
  the step and bends it a little off the heading. `driveAxis` in
  `lib/game/drive.ts`; spec `unit/drive.spec.ts` ("R1 A LEANING HULL'S
  STEP").

## The hull against the world

- `[exe]` **A hull is one body with one collider, an oriented box, centred
  on it** (`objects/vehicle-collision.md` § The body and its box, the per-kind
  resize 0x499CB7..0x499D88, the box class 0x4BC070). Its half-extents, in
  world units, along the hull's length / up / across: AMLAUNCH 384 / 192 / 192,
  AM_TANK 320 / 192 / 192, BOAT 512 / 192 / 256, TANK 352 / 192 / 192, CARRY
  384 / 192 / 256 (`HULL_SHAPES`).
- `[exe]` **The box is centred on the body, 96 over flat ground**
  (`objects/vehicle-collision.md` § The body and its box; the set-down
  0x49E720 puts the body half its depth, 96, over the highest ground under
  its probes). So on flat ground a ground hull's box reaches 96 under the
  ground and 288 over it (`objects/vehicle-art.md`, "box bottom 96 under"),
  not 0 to 384 as its record's box does: a bridge piece, a pig or a crate
  wholly above 288 is not touched, and something sunk up to 96 into the
  ground is. Its own sweep, another hull's and the collision world's all
  meet it there (`lib/game/hullCollider.ts`; spec
  `unit/hullCollider.spec.ts`, R1).
- `[exe]` **It meets the world with flat faces and square corners**
  (`movement/collision-box.md`: every pair test works on faces, edges and
  corners, 0x401227..0x401291, 0x404200, 0x40E6D0). A TANK driven straight at
  a wall meets it with its front face, 352 ahead of its centre; on a slant ψ
  its front corner leads, `352·cos ψ + 192·sin ψ` ahead, up to the corner's
  401. How far round it the world is asked is its corner radius,
  `sqrt(a² + b² + c²)`, about 445 on a TANK (0x4056E2; the sweep's pre-test
  0x4073AF..0x4074B7).
- `[exe]` **The box turns and leans with the hull**
  (`objects/vehicle-collision.md` § The box turns with the hull): the sweep
  takes it through the hull's own rotation in every arm (0x40275E, 0x404290,
  0x40851E, 0x40E786), and the yaw (0x4A847E) and both leans (0x4A83EE,
  0x4A850E) write that rotation. So its long side lies along the heading, and
  a tank nosing up a slope meets a wall ahead SOONER than a level one: its
  lower front edge reaches `352·cos φ + 192·sin φ` ahead, 380 at 10°. A roll
  widens it to the side the same way.

- `[exe]` **Touching anything solid takes the whole frame back**: the move and
  the turn both, with no slide, push or bounce (`objects/vehicle-collision.md`
  § Where it runs, 0x49E7CE and 0x49E82A). So it is the NOSE that meets a
  wall: a TANK driven straight at one stops with its centre 352 short of the
  face, less at most one frame's move, and a hull wedged beside a wall cannot
  swing its nose into it.

- `[exe]` **The ground is not one of the things it touches** (0x49E31B: a
  contact with the landscape only sets a flag). What it does touch, in the
  remake, is the collision world `lib/game/obstacles.ts` builds — the map's
  solid records as boxes, walkways included: the read names bridge and step
  pieces among the solids a hull stops at. A ramp counts as its whole box.

- `[exe]` **A pig, a crate and another vehicle stop it too**, each as its own
  body (`objects/vehicle-collision.md` § The contact gather: "a pig, a crate,
  another vehicle", 0x49E31B; `hullContacts` in `lib/game/hullBody.ts`, the
  bodies gathered by `lib/game/battle/bodies.ts`; spec `unit/drive.spec.ts`,
  "R1..R3"):
  - **a pig is a cube 170 on a side about the middle of its body, never
    turned** (`movement/sweep.md`, 0x4A8F02, halved by 0x405710;
    `movement/collision-box.md` § A pig's box is not turned, the identity
    3×3 at 0x4065FA and the facing kept at `[pig+0x174]`, 0x478B70). Its
    middle is the body's own point, `originY` (`lib/game/body.ts`), the
    remake's convention for where a blow meets a pig. A pig inside a mount,
    in disguise, gone, or a corpse whose dying plays is out of the physics
    and touches nothing (0x406A3C), so a carrier never picks up a pig
    sitting in a building (`objects/building-to-vehicle.md` § A carrier's
    pick-up never takes a pig inside; spec "…and a CARRIER never picks up a
    pig sitting in a building");
  - **a crate is its record's box**, turned as its record is, and met where
    it now is, one still under its canopy higher up (the loader's tail,
    0x4A6245 → 0x4AA830, resized by 0x405650 at 0x4AA990;
    `objects/pog-format.md`). It is not in the collision world a pig walks
    in (`CRATE_TYPES`), only in what a hull meets;
  - **another vehicle is its own kind's box**, turned and leaned as it
    stands, not its record's (the resize 0x499CB7..0x499D88): a TANK nosing
    at a parked TANK's tail stops 352 + 352 short of its middle, where the
    record's box would let it 32 nearer.
- `[exe]` **A pig and a round meet a vehicle at the same box**, its kind's,
  turned and leaned as the hull stands: the vehicle's one body is what every
  toucher's sweep finds (`objects/vehicle-collision.md` § The body and its
  box, the resize 0x499CB7..0x499D88; § The box turns with the hull, 0x4A847E,
  0x4A83EE, 0x4A850E; a pig's box against it 0x402610, a point 0x4084C0 in
  `movement/collision-box.md`). In the collision world a vehicle's record is
  that box (`vehicleBodyOf` in `lib/game/obstacles.ts`), centred on the body,
  and the battle moves and leans it with the hull
  (`ObstacleField.moveTo`); spec `unit/vehicleBody.spec.ts`. What the box
  meets of a pig is the pig's own box, never turned: 160 across and 160 deep,
  80 each side of its middle, and 320 tall from its feet
  (`movement/collision-box.md` § A pig's box, `MakeCollider(0, 160, 320, 160)`
  at 0x466F19; § Where the box stands, its centre 160 over the ground,
  0x479860). So in the exe a pig walking at a level TANK's nose stops 352 + 80
  from its middle, where the record's box would stop it 32 nearer, and at an
  AM_TANK's 320 + 80, 32 farther in; nosed up 10° its lower front edge
  reaches about 380 ahead and stops the pig there. A round is stopped inside
  the same box. The remake meets it with its own pig, not yet the exe's (the
  `[gap]` under Not built yet, #575). `[measured]`
  Every one of the 21 shipped vehicle records is 384 high, the kind's own
  height, so the box is the record's height lowered by 96, a TANK's length
  is 704 against 640 and an AM_TANK's 640 against 704, and it leans.
- `[exe]` **Touching a pig is the RAM, and the frame is taken back all the
  same.** The touch that undoes the frame is the one the sweep's pump hands
  to the pig's `OnHit` (0x49E913 → 0x478061): a tank stops where it was and
  the pig takes twenty points and the throw, a carrier stops and takes its
  own side's pig aboard, and an enemy stops a carrier and is left alone. The
  ram is refused unless the frame's drive ran — a key down, `[veh+0xC0]`
  (0x478092) — so a settling hull a pig stands in is held still and hurts
  nobody (0x49D5DA). The knock's bearing is from where the hull's box stood
  when it touched (`ramOver` in `lib/game/ram.ts`).

- `[measured]` **No shipped vehicle is parked touching anything**: over all
  61 POGs, each of the 21 ground vehicles' box, built where its record puts
  it — leaned four times and set down — touches no other solid box, no other
  hull's own box and no crate
  (`e2e/002/hull-lean.spec.ts`, "every shipped hull on flat ground…").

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
  lower than the record's box (§ The hull against the world).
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
  ([space-and-scale.md](space-and-scale.md), `HEIGHT_SCALE`), so the cut is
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
  barrel ([barrels.md](barrels.md)).
- The remake keeps the lean as a pitch and a roll beside the box's yaw, each
  turn added to its angle, where the exe multiplies its rotation matrix; the
  frame's turn runs on the drive's own clock, `FRAME_SECONDS`, so a hull
  leans as far per unit driven as the original's.
- `[measured]` **Parked, OASIS's tanks lean only a little**: after the four
  build-time leans, two lean 11 4096ths along and 8 across, one 26 across,
  and three not at all, against the remake's ground at `HEIGHT_SCALE` 1
  ([space-and-scale.md](space-and-scale.md)) — a throwaway script over the
  shipped POGs and `leanAtBuild`. The other shipped vehicles: BAY's AMLAUNCH 25 across, the
  `GEN*` templates' up to 25, SNAKE's two CARRYs none.

## A tank's magazine

`lib/game/vehicles.ts` (`vehicleMagazine`), `lib/game/magazine.ts`; spec
`unit/tankMagazine.spec.ts`.

- `[exe]` **A TANK is built with two cells: 47 TANK AIRBURST with one round
  and 48 TANK BAZOOKA unlimited** (`skills/crate-makers.md` § The vehicles'
  magazines, 0x499B09). It never offers 49.
- `[exe]` **An AM_TANK is built with 48 unlimited and 49 TANK MORTAR with one
  round** (0x499B90). It never offers 47.
- `[exe]` **The rounds are the vehicle's, not the pig's.** Sat in a tank, a
  pig's menu is the tank's cells in that order (`skills/menu.md` § The
  builder, 0x468C26). A shot from the seat is paid by the pig's own slot of
  that skill if it has one, and otherwise by the tank's cell
  (`Pig::Attack`'s spend, 0x46975E..0x469855). So once the one 47 is fired,
  it is spent for every pig that climbs into that tank for the rest of the
  battle; another tank still has its own.
- `[exe]` **A spent cell stays on the menu with nothing in it**, and SELECT
  refuses it: the vehicle's cell goes down by one and is not emptied
  (0x469830), where a pig's own slot is emptied and the rest re-sorted
  (0x4697B3). A cell of count 0 is listed and cannot be chosen (0x468C74,
  0x493333).
- `[exe]` **After the mount's cells, the pig's own 57 SPECIAL OPS, 58 AIR
  STRIKE and 59 CLUSTER AIR STRIKE, and nothing else it carries**, then SKIP
  TURN: in a vehicle or a building the menu's builder skips the pass that
  lists a pig's weapons and keeps only those three in the other two
  (`skills/menu.md` § The builder, 0x468DEF..0x468DFC, 0x468EAF..0x468EBE;
  SKIP TURN last, 0x468F13). So a pig with an AIR STRIKE in a TANK sees 47,
  48, 58, SKIP TURN; in a carrier, EJECT PIG, 58, SKIP TURN. Each keeps its
  own count, and one at nothing is listed and refused as above.
  `lib/game/indoors.ts` `choosableIn`; spec `unit/mountMenu.spec.ts`.
- The carriers' one cell is EJECT (below); the BOAT has no magazine.

## A troop carrier's EJECT

`lib/game/ejectPig.ts`; spec `unit/ejectPig.spec.ts`.

- `[exe]` **The two carriers, AMLAUNCH and CARRY, offer one cell: 62 EJECT
  PIG** (`skills/menu.md` § A vehicle's magazine, 0x499C15, 0x499C1F). Its
  count is the number of pigs aboard besides the first (0x49A324..0x49A339,
  0x49A3E3..0x49A3FD). A tank does not offer it. EJECT is not a weapon, so a
  carrier is still unarmed: it has no barrel and nothing to aim.
- `[exe]` **With nobody else aboard the cell is there and cannot be
  chosen**: a cell whose count is 0 is listed and SELECT refuses it
  (0x493333). The menu stays up and nothing changes hands. This holds for any
  empty cell (`ui/skillMenu.ts`, `selectable`).
- `[exe]` **Used, it puts the last pig that got in back out**, unless that is
  the pig using it; then it puts out the pig that got in just before that one
  (`Pig::Attack`'s arm 0x46A3FD..0x46A458). The pig at the wheel stays aboard.
  The passenger goes out by the vehicle's own door (clip 7, 1024 units off the
  hull's side, stood on the ground, `objects/getting-inside.md` § The four door
  arms), and the count goes down by one.
- `[exe]` **A passenger put out onto a wall tile is hopped off it at once**,
  the frame after the door's clip ends, as the pig at the wheel is when it
  leaves a vehicle onto a wall. The vehicle's toggle asks about the spot it
  stands any pig on and starts its wedge clock at 26 frames there (0x47CA0E,
  0x47CA1E), one past the 25 the pig update throws a pig out of a wall at
  (0x46D8A9, `Pig::EjectFromWall`), so he lands where a pig may stand
  (`objects/getting-inside.md`). Stood on open ground he stays standing, and
  one left higher over something in the way falls from there with no clock
  running. The remake hands such a passenger to the thrown pigs' flights
  (`lib/game/tumble.ts`), which throw him on their first frame.
- `[exe]` **The sound is bank index 46, `P_BOUNCE`**, at volume 60 or 76 and
  pitch 100 or 116 (0x46A485..0x46A4A3; the name is measured off
  `Audio/sfxday.srl`).
- `[exe]` **It costs nothing and keeps the turn**: the spend leaves 62's cell
  alone (0x46982B), and record 62 is one of the thirteen that do not end a turn
  (`lib/game/spend.ts`). The remake does not count it as the turn's one blow
  either, the same as the healing hands and the pick-pocket, so a driver can
  put out one passenger after another.
- The remake does not hand the turn over while a passenger is still gliding
  out (`lib/game/battle/waits.ts`, `settling`).

## A hull on water

`lib/game/hullWater.ts`, stepped by the engine after the frame's drive and
before the wreck's update (`lib/game/engine.ts`), and read by the battle's
waits (`lib/game/battle/waits.ts`); spec `unit/hullWater.spec.ts`. The reading
is `objects/vehicles.md` § Water; where it can happen is
`objects/hull-water-reach.md`.

- `[exe]` **Every frame, every ground hull**, moving or parked, whoever's turn
  it is: 0x49C430 runs at the end of the drive wrapper (its one caller,
  0x49DF16) and asks the tile under the hull's centre for type 4 or 0xB
  (masked 0x1F, 0x49C4B4..0x49C4C8) and `IsInWater` (0x49C50A) —
  `TerrainQuery.isWater`'s three questions ([terrain.md](terrain.md)). The
  water bit over any other type is dry to it.
- `[exe]` **AMLAUNCH, AM_TANK and BOAT are amphibious**: kinds 0..2 return
  before any hurt (`cmp eax, 2 ; jle`, 0x49C528..0x49C52D). The compare is the
  only place the kinds are told apart; the stat table holds no flag.
- `[exe]` **A TANK or a CARRY loses one point a frame** on such water:
  `TakeDamage(0x80, 1)` (0x49C531..0x49C543), the 1 silencing the floating
  number (0x49A21A). From 150 points the 150th frame, six seconds at the
  battle's 25 a second ([time.md](time.md)), leaves nothing and makes the wreck
  (0x49A2D8..0x49A2E4), whose bang and blast come in that same update
  (`objects/vehicle-wreck.md` § The wreck, 0x49ABB9; § A vehicle breaks). Driven
  off the water, it keeps what it has: nothing heals a hull.
- `[exe]` **The turn waits while it sinks**: every such TakeDamage raises
  `[0x537FC0]` (0x49A2B7), the first test of the wait after a blow
  (`turns/aftermath.md`, 0x495288), so no blow's wait hands the turn on in a
  frame a hull lost a point to water.
- `[exe]` **In the campaign no TANK or CARRY ever meets such water**: OASIS and
  SNAKE have no tile that is type 4 or 0xB under the water bit. A TANK on a
  generated level (MULTI-PLAYER, GENERATE) stands on dry ground some ten tiles
  from the pools of GENMUD's and GENSNOW's ground and can be driven into them;
  no generated level holds a CARRY (`objects/hull-water-reach.md`). BAY's water
  is reached by its AMLAUNCH, which is spared.
- `[exe]` **The sink asks the hull's ground contact first**, `[veh+0x105]`
  (0x49C4B7): 1 when its last contact gather found a corner of its box on the
  ground and touched no other body, 0 when it touched a pig, a crate, another
  hull or any solid thing of the map (0x49E28D, 0x49E337, the gather stopping
  at the first record that is not the ground, 0x49E335 → 0x49E351;
  `objects/hull-wake.md` § `[veh+0x105]` when it goes back to sleep), and 0
  too when no corner of its collider is at or under the ground: the
  heightfield's box test counts the eight corners at whole heights against
  `Map::SampleHeight` (0x40E6D0, 0x40E80C; `movement/pig-ground-step.md`).
  The collider reaches 192 under the body and the probes 96, so a set-down
  hull has a corner in the ground on any plane and on the flat whatever its
  lean; only ground falling away under all four bottom corners, a peak or a
  crest, leaves it 0, and the flood a TANK sinks in is flat
  (`objects/hull-water-reach.md` § Water). A hull
  gathers on a frame it is driven and on each frame it settles after, and a
  parked one keeps its last value (0x49D5DA..0x49D602). So **a TANK or a
  CARRY left on water pressed against a pig, a crate or another hull does not
  sink**, however long it stays, until it is driven again with nothing in the
  way. The remake keeps the flag as `Building.onGround`
  (`lib/game/indoors.ts`), written by the drive (`lib/game/battle/hull.ts`) and
  the settle (`lib/game/battle/lean.ts`) on the pose the set-down and the lean
  leave, its ground half `lib/game/hullGround.ts` (#562). A hull in the air does not reach
  the sink at all (0x49A86D); the remake has no airborne hull yet (#658).

## A vehicle breaks

`lib/game/hullDamage.ts`, `lib/game/hullWreck.ts` and the hulls' half of
`burst` (`lib/game/blast.ts`); spec `unit/hullWreck.spec.ts`, and on the canvas
`e2e/002/hull-wreck.spec.ts`. The reading is `objects/vehicle-wreck.md`.

- `[exe]` **A ground vehicle has 150 points**, or its record's own field 12:
  the stat table's 19200 (0x49991D), overwritten by `field12 << 7` when that is
  not 0xFF (0x4A6179..0x4A61AA). GENMUD's TANK and AM_TANK carry 25
  (`objects/vehicle-health.py`), and so does the proving ground's AM_TANK, which
  is GENMUD's record. Every hurt goes through one TakeDamage (0x49A1F0): a point
  or more shows its number over the hull (0x49A20E), and under one point left it
  is a wreck (0x49A2D8..0x49A2E4), whatever hurt it.
- `[exe]` **A blast reaches it** through its own contact handler (0x49C650):
  any effect of id 0x41..0x63 but 0x5C..0x61, so gas and the medicine ball pass
  it by; the usual falloff, cut to whole points (0x49C69E); and an `I_METAL`
  clang at volume 80 on every blast that reaches it, a wreck's too (0x49C744).
- `[exe]` **A round stopped in its box takes its row's damage whole** — 20 for
  a pistol, a rifle or a tranquilliser dart, 40 for the sniper rifle, 15, 8, 4,
  3 or 6 for the rapid guns and the shotguns, nothing for the medic dart — with
  its number and no clang (0x43831E..0x43832D, `objects/vehicle-wreck.md` § A
  bullet). A grenade, a shell, a rocket or a missile hurts it only by its blast.
- `[exe]` **Nothing else hurts it**: no blade, no fall, no ram, no bump from
  another vehicle (0x49C663), and nothing heals it (`objects/vehicle-wreck.md`
  § What does not hurt a hull).
- `[exe]` **It goes on its next update** (0x49ABB9), in one frame: the bang,
  `E_1` at volume 100 and pitch 90, the building's own (0x49AC56); its record's
  command (0x49A1BA → 0x4AA170); every pig inside put out where it sits, toward
  the middle of the map, as from a broken building (0x49A1CE → 0x46A5B0); the
  hull off the map with its barrel, nothing left to board or to bump (0x499F40);
  and then its blast, id 0x43, **forty points at the core, radius 2048, force
  1500** (0x49ACC3), which catches everyone who was inside — forty each, the
  driver's turn ending with it — and anyone near it, down to a quarter at the
  rim. It is nobody's weapon and credits nobody.
- `[exe]` **Water wears a TANK or a CARRY down**, a point a frame, quietly, and
  wrecks it in the same update its last point goes (§ A hull on water).
- `[gap]` **The second effect a wreck raises (id 2) and the camera mode 0x0A
  it hands the camera when the hull was the camera's subject** (0x49ACFD,
  0x49AD29) are not read; the camera holds on the spot like any break
  (senyaak/pigs-disasm#291).
- `[gap]` **A hull carried out of the map is not put back and wrecked**
  (0x49E190): what could carry one there — who wakes a hull's body — is not
  read (senyaak/pigs-disasm#291).
- `[gap]` **Every hurt to a hull adds to the current pig's `[+0x1D4]`**
  (0x49A2CD), whose meaning is not read; the remake keeps no such tally
  (senyaak/pigs-disasm#291).

## Not built yet

- `[gap]` **A hull that touches a crate does not collect it.** The crate's
  own contact handler gives a toucher that is a vehicle the crate
  (`weapons/jetpack.md` § The other side, 0x4664F0, the vehicle arm from
  0x46669F, 0x49A680 then 0x465420 to the current pig or 0x465200); the
  remake only stops the hull at it (senyaak/pigs-disasm#258).
- `[gap]` **A vehicle's box meets the remake's pig, not the exe's**: an
  unturned square `PIG_RADIUS` (85) each side of its middle, where the exe's
  is 80, tall from the feet to `PIG_HEIGHT` (5 × 64), the remake's walking
  body every wall is asked over, where the exe's is 320 over the feet in its
  doubled heights, 160 in ours (`fromExeY`, [space-and-scale.md](space-and-scale.md))
  (`walkingPig` in `lib/game/obstacles.ts`). So a pig stops at a level TANK's
  nose at 352 + 85, 5 farther out than the exe's 352 + 80. Bringing
  `PIG_RADIUS` and its users to the exe's box is #575.
- `[gap]` **A turned hull is tested against a turned body in the exact frame,
  not in the exe's fixed order.** The exe composes the hull's turn and the
  other body's in a fixed order that takes the hull's turn about the other
  body's axes (`objects/vehicle-collision.md` § The box turns with the hull,
  0x402960). That differs from the exact frame change in two cases: a LEANING
  hull against a yawed body is tested with its lean about axes turned by that
  yaw (pitched nose-up against a body turned a quarter round, it is tested as
  rolled); and a YAWED hull against a body tilted out of the vertical — the
  kind-1 pieces from name index 110 up, whose turn the POG loader writes over
  the body's (0x4AAB4A) — is tested yawed about that piece's tilted axis. The
  remake takes the world box into the hull's turned frame exactly
  (`lib/game/hullBody.ts` `hullTouches`); its world boxes are all upright
  (`worldBox`), so only the first case could show. Which bodies a hull meets
  carry a turned rotation was not read — senyaak/pigs-disasm#178.
- `[gap]` **The pig's own 57..59 in a mount's menu follow its slot order**:
  the exe lists first those not just handed over and then those that were
  (`skills/menu.md` § The builder, 0x468D81 and 0x468E4A, the byte at slot
  +8 that `Pig::GiveSkill` sets), and the remake carries that mark on a slot
  (`gained`, `lib/game/inventory.ts`) but its menu does not order by it.
  The same mark orders the menu on foot (slots
  under 50, then 50 and up, then every slot just handed over; 0x468D17,
  0x468D81, 0x468E4A), where the remake lists the slots in plain order too —
  #407.
