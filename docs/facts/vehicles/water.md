# A hull on water

`lib/game/hullWater.ts`, stepped by the engine after the frame's drive and
before the wreck's update (`lib/game/engine.ts`), and read by the battle's
waits (`lib/game/battle/waits.ts`); spec `unit/hullWater.spec.ts`. The reading
is `objects/vehicles.md` § Water; where it can happen is
`objects/hull-water-reach.md`.

- `[exe]` **Every frame, every ground hull**, moving or parked, whoever's turn
  it is: 0x49C430 runs at the end of the drive wrapper (its one caller,
  0x49DF16) and asks the tile under the hull's centre for type 4 or 0xB
  (masked 0x1F, 0x49C4B4..0x49C4C8) and `IsInWater` (0x49C50A) —
  `TerrainQuery.isWater`'s three questions ([terrain.md](../terrain.md)). The
  water bit over any other type is dry to it.
- `[exe]` **AMLAUNCH, AM_TANK and BOAT are amphibious**: kinds 0..2 return
  before any hurt (`cmp eax, 2 ; jle`, 0x49C528..0x49C52D). The compare is the
  only place the kinds are told apart; the stat table holds no flag.
- `[exe]` **A TANK or a CARRY loses one point a frame** on such water:
  `TakeDamage(0x80, 1)` (0x49C531..0x49C543), the 1 silencing the floating
  number (0x49A21A). From 150 points the 150th frame, six seconds at the
  battle's 25 a second ([time.md](../time.md)), leaves nothing and makes the wreck
  (0x49A2D8..0x49A2E4), whose bang and blast come in that same update
  (`objects/vehicle-wreck.md` § The wreck, 0x49ABB9; [wreck.md](wreck.md) § A vehicle breaks). Driven
  off the water, it keeps what it has: nothing heals a hull.
- `[exe]` **The water takes nothing from a pig sitting in one**, nor sends it to the
  shore: a pig in state 3 or 4 skips the whole ground update, the bite with it
  (`objects/inside-update.md`, 0x46D74F..0x46D761; 0x470012). `riding` in
  `lib/game/drowning.ts` and `lib/game/walkHome.ts`; specs
  `unit/dyingInside.spec.ts`, `unit/swimAshore.spec.ts`.
- `[exe]` **One that gets in out of the water is dry from the press on.** The door's
  clip is an attack, and through an attack the ground update puts the frames in the
  water, `[pig+0x384]`, to nothing and asks no water (0x46FE18 → 0x470149;
  `objects/climb-hit.md`). So the water does not bite it out of its climb, and
  inside it may act and open the skill menu at once. `midAttack` in
  `lib/game/battle/mayAct.ts`; spec `unit/boardFromWater.spec.ts`.
- `[gap]` **Getting out of a vehicle onto water counts from nothing here.** The exe
  splashes the pig in and starts its count at 6 (0x47CA79..0x47CA89), so at the
  turn's end it makes for the shore at once; here it waits its five frames first.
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
  (`lib/game/indoors.ts`), written by the drive (`lib/game/battle/hull.ts`),
  the settle (`lib/game/battle/lean.ts`) and a toss's flight
  (`lib/game/battle/toss.ts`) on the pose each leaves, its ground half
  `lib/game/hullGround.ts` (#562). A hull in the air does not reach
  the sink at all (0x49A86D; [hull-and-world.md](hull-and-world.md) § Thrown by a
  pig walking home).
