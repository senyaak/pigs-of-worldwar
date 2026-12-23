# The hull against the world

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
  pieces among the solids a hull stops at. A ramp is its turned plank
  ([../bridges-and-ramps.md](../bridges-and-ramps.md)).

- `[exe]` **A pig, a crate, a dead pig's boots and another vehicle stop it too**, each as its own
  body (`objects/vehicle-collision.md` § The contact gather: "a pig, a crate,
  another vehicle", 0x49E31B; `hullContacts` in `lib/game/hullBody.ts`, the
  bodies gathered by `lib/game/battle/bodies.ts`; spec `unit/drive.spec.ts`,
  "R1..R3"):
  - **a pig is a box 160 × 320 × 160 from its feet up, never turned**
    (`movement/collision-box.md` § A pig's box, 0x466F19; § Where the box
    stands, its middle 160 over the ground, 0x479860; § A pig's box is not
    turned, the identity 3×3 at 0x4065FA and the facing kept at
    `[pig+0x174]`, 0x478B70; `lib/game/pigBox.ts`, spec
    `unit/pigBox.spec.ts`). A pig inside a mount,
    in disguise, gone, or a corpse whose dying plays is out of the physics
    and touches nothing (0x406A3C), so a carrier never picks up a pig
    sitting in a building (`objects/building-to-vehicle.md` § A carrier's
    pick-up never takes a pig inside; spec "…and a CARRIER never picks up a
    pig sitting in a building"). A corpse still lying (state 6) is in it: a hull
    of any kind, a carrier too, knocks it up
    ([../remains.md](../remains.md) § A dead pig knocked up);
  - **a crate is its record's box** (what the touch does to it is
    [hull-and-crates.md](hull-and-crates.md)), turned as its record is, and met where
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
  the same box. `[measured]`
  Every one of the 21 shipped vehicle records is 384 high, the kind's own
  height, so the box is the record's height lowered by 96, a TANK's length
  is 704 against 640 and an AM_TANK's 640 against 704, and it leans.
- `[exe]` **Touching a pig is the RAM, and the frame is taken back all the
  same.** The touch that undoes the frame is the one the sweep's pump hands
  to the pig's `OnHit` (0x49E913 → 0x478061): a tank stops where it was and
  the pig takes twenty points and the throw, and a carrier stops and takes its
  own side's pig aboard. Any pig a carrier refuses takes the tank's knock
  (0x4782ED..0x478411), and the turn ends as it does from a tank's: a pig of
  another side (0x478201), and one of its own whose health, less the damage it
  took this turn once more, is under a point (0x478214..0x478222). A hidden pig
  is met by no hull, its body being out of the sweep (0x47D3B6). The
  ram is refused unless the frame's drive ran — a key down, `[veh+0xC0]`
  (0x478092) — so a settling hull a pig stands in is held still and hurts
  nobody (0x49D5DA). The pig a carrier takes climbs in by the vehicle's own
  door from where it was touched, listed at once and inside at the clip's end
  (0x4782B0..0x4782BD → 0x469F21), its disguise shed first (0x478236), and
  always from the crouch: one caught in the air hangs there through it (0x47825F,
  0x47827D). His body is out of the physics from the first frame (0x46A0ED), so
  the carrier settles through him. Nothing asks how many are aboard. Nobody
  drives meanwhile ([../turns.md](../turns.md)).
  `climbIn` in `lib/game/ejectPig.ts`. The knock's bearing is from where the hull's box stood
  when it touched (`ramOver` in `lib/game/ram.ts`).
- `[play]` **A ram that hurts ends the turn, as a weapon does**: "будет урон и конец
  хода — считается атакой". `[manual]` A carrier's pick-up does not: "picking up a
  group of your chums" in one go (`ramWasAttack`).

- `[measured]` **No shipped vehicle is parked touching anything**: over all
  61 POGs, each of the 21 ground vehicles' box, built where its record puts
  it — leaned four times and set down — touches no other solid box, no other
  hull's own box and no crate
  (`e2e/002/hull-lean.spec.ts`, "every shipped hull on flat ground…").

## Thrown by a pig walking home

`[exe]` throughout, `objects/hull-wake.md`; `lib/game/battle/toss.ts` and
`lib/game/hullFlight.ts`, pinned by `unit/hullToss.spec.ts` and, on a shipped map,
`e2e/002/hull-toss.spec.ts`.

- **A hull that touches a pig on its way home from past the edge**
  ([map-limit.md](../map-limit.md)) **is tossed away from it**: 64 units a frame,
  45 degrees up, along the bearing from the pig to the hull, whatever speed it had
  (0x47751F). The pig is neither thrown nor hurt: the arm returns before the ram
  (0x47740A, 0x477539). No other touch moves a ground hull, and no blast does
  (0x40A2C4).
- **Each touch costs the hull one point**, its "1" floating over it (0x47752F,
  0x49A20E); with a point left or less it is wrecked (0x49A2D8). Nothing counts
  the touches, so a pig that catches it up takes another, and a frame on which the
  world step finds the pig as well as the hull's own gather costs two (0x416896,
  0x49E86B).
- **It is the touch that counts, not who moves**: driven, or settling after a
  stop, the hull finds the pig (0x49D5FA → 0x49D679); parked, the pig's own step
  finds the hull, before the step's answer is read (0x46B753).
- **The flight**: a frame is a drag of 1/128, the move, then 10 of gravity. A
  set-down hull's box is 96 in the ground, so its first step lifts it out: about
  95 in one frame (0x40E875..0x40E8C2). On flat ground it comes down on the ninth
  step, 392 out, and slides by the tile: 392 in all on types 4 and 11, about 480 on
  type 0, 782 on type 8. Against a building it keeps 0.16 of its closing speed.
  It turns one to twenty-five 4096ths a frame, rolled on its first airborne frame
  and kept (0x49A87D..0x49A895).
- **It rests** on the thirteenth step running that moves it 40 or less
  (0x4154C4..0x4154D0), its box's bottom on the ground and not set down, about 95
  higher than a parked one stands; a hull that was driven then settles onto the
  ground, and a parked one stays up until it is driven (0x49D5DA..0x49D602).
- **In the air the drive does nothing, it does not sink, and the landing costs
  nothing** (0x49A86D → 0x49A873). Every wait for the stage to stop moving waits
  for it (0x415420, `battle/waits.ts`).
- **Past ±15871 on x or z it is put back where it was and wrecked**, and the
  acting pig inside loses its turn (0x49A8C3..0x49A9BA, 0x49E1A2).
- **It happens near the edge only**: a hull standing where its map put it is met
  only where the ground at the line is water or a wall tile, which the pig walks on
  over; one driven up to the edge, on any ground (`objects/hull-wake.md` § Where the
  two can meet).
- `[gap]` **Whether a pig's own step meets a hull already in the air** hangs on
  which of the two shapes was built later (0x406F2F..0x406F3D), not read
  (`objects/hull-wake.md` § Open). The remake always meets it, a point; if the exe
  does not, the hull's two sweeps find the pig, two points a frame: open, senyaak/pigs-disasm#928.
- `[gap]` **Two bodies in the air**, the hull and a flying pig or another hull,
  pass through each other: the two-body answer between them is not worked in the
  notes: open, senyaak/pigs-disasm#928.

## Not built yet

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
