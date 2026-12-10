# The computer's aim

How the computer works out its aim, whether it takes the shot, and how far
the shot strays from that aim. Whom it shoots
and with what is [../ai.md](../ai.md); how it walks to shoot is
[computer-walk.md](computer-walk.md).

## There is no level

- `[exe]` **No screen offers a difficulty, and the computer's controller is
  built without one.** Its constructor keeps the nation and nothing else, and
  none of the level-setup bytes is read by its code (`ai/aim-error.md` § The
  controller is built without a level, 0x441370, 0x4413AC; § What was
  searched for a level setting).
- `[exe]` **The computer's one skill is its aim error.** Once the aim is
  solved, the charge, the pitch and the bearing each get a random push, and
  one divisor sizes all three (`ai/aim-error.md` § 0x446DF0, the error).
  `lib/game/aimError.ts`, applied by the brain's shot in `lib/game/grunt.ts`.

## A gun is aimed straight, and taken only on a clear line

- `[exe]` **The computer does not search a gun's aim.** For a gun, skills
  6..18, 45 and 46, its aim solver points the shot at the target's body: the
  bearing to it, the pitch of the straight line to it, and a full charge
  (`ai/aim-solver.md` § The straight branch, 0x415767, 0x4157F3, 0x4157F7).
  `lib/game/gunLine.ts`, `gunAim`. The brain's hands turn and pitch the gun
  along that line in our space (`lib/game/grunt.ts`).
- `[exe]` **It keeps the shot only when two unseen test flights of that aim
  pass** (0x41587D, 0x4158B5..0x4158C3; `ai/aim-solver.md` § The flight
  0x415E30, § For an unaimed weapon). Both fly at the gun's real speed, 299 a
  frame for a speed-300 gun, straight for its life and then falling under
  gravity 10. A flight stops at the first frame end under the ground plus its
  margin, outside ±16384, or under the target's height after having been at
  or above it. The margin is the shot's collider's `[collider+0xC]` made whole
  plus 32 (0x415F59..0x415F64, 0x4161C5; `ai/aim-solver.md` § For an unaimed
  weapon): 48 for a bullet's null point, 96 for the sphere of 14 FLAME THROWER
  and 46, 87 for the box of 15 ROCKET. `lib/game/gunLine.ts`, `groundMargin`.
  - The first must stop no nearer the shooter than the target. So a rise of
    the ground under the line, or a target past the gun's straight range,
    declines the shot: the level RIFLE reaches 33 × 299 = 9867, worked from
    the loop.
  - The second also tests, from its 6th frame end on, the pigs, boxes and
    crates filed in the 3 × 3 block of 2048-unit grid cells round the
    shooter's cell, and must stop no nearer than √(d² − 256²). Something
    standing where a frame end falls in that band declines the shot — the
    target itself too, when a frame end lands on the near side of its box.
    Anything nearer than the 6th frame end, or filed beyond the block, is shot
    through. A pig in a building or a vehicle, or hidden, is never found.
  - A frame end meets a pig or a box by the pair test of the shot's shape
    with a box, the shape standing still (`ai/aim-solver.md` § When flight 2
    stops in a box): a bullet's point when it is inside the box or on a face,
    every face counted (0x403ED0, its static test 0x4063A2..0x40640C); the
    sphere of 14 and 46 when it comes within 64 of a face, out to a square
    past the edges (0x404200); the box of 15 when the two boxes overlap
    (0x402610), flying level in the pose it was fired in (0x432371). Only a
    thing whose centre is within its own corner radius plus the shot's is
    tested at all (`movement/sweep.md` § The candidates, 0x406985..0x406A36),
    which keeps the sphere off a box's far corners.
- `[exe]` A declined shot is given up: the kind-1 arm answers −2
  (0x445C93..0x445C9A) and the turn drops the plan for the next in its list
  ([computer-plan.md](computer-plan.md)). The brain tests once a plan, from
  where the walk left the pig (`lib/game/grunt.ts`). None of it is seen: the
  shot actually fired flies as `lib/game/bullets.ts` has it.
- `[exe]` **The points are the pigs' bodies, 160 over their feet**, and a
  pig on the line is its box: 80 either side along x and along z, never
  turned, and 160 above and below the body (`Pig::Pig` resizes it to 160 ×
  320 × 160 at 0x466F19; `Pig::GetGroundY` puts the body 160 over the ground,
  0x479878; `movement/collision-box.md` § A pig's box, § Where the box
  stands). `lib/game/aiGround.ts`, `exeBodyY`; `lib/game/gunLine.ts`,
  `lineWorldFor`.
- `[gap]` **A ramp on the line** is the remake's sloped box, asked at the
  shot's centre: the exe's tilted plank is not built anywhere in the remake
  (`objects/ramps.md` § In the remake). Owned by #393, which builds a ramp
  piece as the exe's turned box.
- `[gap]` **What is awake during the test**: the exe steps every awake body
  with the second flight (`ai/aim-flight-awake.md`); the flights here treat
  the world as standing still. Owned by #833 (R2, a flying body carried
  along its flight for the length of the check).

## The divisor

- `[exe]` It starts at 8 minus the shooting pig's TIER, the rung of its career
  ladder: a GRUNT 0, each career's three rungs 1, 2 and 3, COMMANDO 4, the
  three heroes 5, 6 and 7 (the table 0x4C2F10, read at 0x446E31;
  `lib/game/ranks.ts`, `tierOf`).
- `[exe]` **In any game of more than one side every computer pig counts as
  tier 2**, whatever its rank (0x446E3C..0x446E47). A skirmish always has at
  least two.
- `[exe]` An AIMED weapon — skills 19..34, 39..44 and 47..49 — adds one step
  per 3072 units of range and takes one off per four map ids
  (0x446E66..0x446E82), then floors it at 2 (0x446E84). 28 MORTAR adds 5 on
  top (0x446E8E). The range is the distance from the shooter to the target in
  the exe's units, heights put back into its doubled space
  ([space-and-scale.md](space-and-scale.md)). The map id is the map name
  table's index, 0 for a name it lacks (0x42CA87..0x42CA8C).
- `[exe]` So in the campaign a GRUNT on ROAD (map 0) at close range aims at
  8, and its pigs aim better the higher their rank and the higher the map's
  id, which is not the campaign's order. In a skirmish every map's id is 24
  or more, so an aimed shot is at the floor, 2, unless the target is very far
  off (`ai/aim-error.md` § What that makes the error in a skirmish).

## The pushes

- `[exe]` For a divisor `e`, each push is drawn and then given a sign by a
  coin: the charge by `e` plus 64 times a draw of 0..e−1, the pitch by `e`
  plus twice one, the bearing by `e` plus three times one (0x446E97,
  0x446EDD, 0x446F63). At 2: the charge ±2 or ±66 out of 0xFFF, the pitch ±2
  or ±4 and the bearing ±2 or ±5 out of 4096 a turn. At 8: ±8..±456,
  ±8..±22 and ±8..±29.
- `[exe]` A charge pushed past 0xFFF is 0xFFF, and so is one pushed below 0:
  the clamp compares unsigned (0x446EC9..0x446ED4).
- `[exe]` The pitch of 28 MORTAR stays at 45° or above and a pig in a building
  pitches no higher than 45° (0x446F2F, 0x446F48). The engine's own clamps
  already hold both: the mortar's floor (`lib/game/aim.ts`, `FLOOR_LOB`) and a
  pillbox barrel's ±512 (`lib/game/buildings.ts`, `barrelRange`).
- The draws come from the brain's own stream, seeded off the battle's seed
  (`lib/game/ai.ts`, `roll`), never `Math.random`
  ([code-layout.md](code-layout.md)). The error is rolled once a turn for the
  weapon it is rolled for.

## The second press

- `[exe]` **The computer sets off only the shot parked on its pig, and only
  one whose row carries the hand-detonate flag.** Its second press answers
  nothing with no shot in the pig's parked pointer, or with one whose flag
  is clear — a doused grenade's included, the douse clearing it — and
  otherwise measures that shot against the point it aimed at
  (`ai/executor-arms.md` § 0x449E40: the second press;
  `weapons/fire/water-douse.md`, 0x437D44). So it is the pointer the
  player's press goes to (0x494829, [weapons/airburst.md](weapons/airburst.md)),
  not what is in the air: an AIRBURST's sub-shells falling owe it no press,
  and a turn the throw spent is done for the seat. `detonatorShot` in
  `lib/game/battle/machineFacts.ts`, read by the brain's facts and the seat's
  mull (`lib/game/battle/machine.ts`); `unit/armedParkedShot.spec.ts`.
  When the brain presses inside that is still its own window
  (`lib/game/grunt.ts`); the exe's is the gap below.
- `[exe]` **A thrown grenade is never "down" to the computer.** Nothing
  stills it ([weapons/lob-bounce.md](weapons/lob-bounce.md)), and the exe's
  end-of-turn wait holds while a projectile is live in state 0..2 or 4..6 —
  a grenade on its fuse is in state 1 (`turns/aftermath.md` § `0x436DD0`,
  0x436DE5..0x436E00). So a throw with no planned press is watched until it
  leaves the list, pressed only inside the brain's own window on a foe.
  `lib/game/grunt.ts`;
  `unit/grunt.spec.ts` (#569).

## Not built

- `[gap]` **The light branch.** An unaimed weapon takes a smaller error: 2
  times in 3 (1 in 2 for a SCOUT) the pitch and the bearing are pushed by
  half of `8 − tier` (0x447046..0x4470E7). Which unaimed deeds reach it is
  the note's open point (`ai/aim-error.md` § Open, the light branch's
  skills), so an unaimed shot carries no error here.
- `[gap]` **The second-press window** `[ai+0x488]`, which this routine also
  sets and whose one reader is 0x449EF6 (`ai/aim-error.md` § `[ai+0x488]`).
  Its ESTU arm reads `[ai+0xE4]`, whose writers are not read (§ Open).
- `[gap]` **The campaign's second lap** has no error at all (0x446DF5, the
  flag set at 0x430A25); the remake has no second lap. Whether a saved army
  brings the flag into a skirmish is not read (§ Open).
- `[gap]` The hands' own tolerances are coarser than the skirmish's error:
  the brain stops turning within `FACING` (about 13 units of 4096) and
  re-pitches only past `PITCH_WITHIN` (12), so a push of a few units can be
  lost in them (`lib/game/grunt.ts`); how the exe lines up and how close it
  stops is senyaak/pigs-disasm#244.
