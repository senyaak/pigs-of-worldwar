# The computer's walk

How a computer pig gets from where it stands to where it shoots from, to
where it strikes and to a crate: the exe's path search, the exe's walk, and
the one defect between them. On the PC the defect stops every walk, and the
core builds it so: in the shipped game no computer pig walks. Everything below
the path search's bounds test runs only under the walk's patch, switched off
([exe-fixes.md](exe-fixes.md); `lib/game/patches.ts`,
`lib/game/walkPatch.ts`).
The rest of the computer's turn — whom it goes for, what it carries, where
else a walk may end — is [../ai.md](../ai.md) and the issues it names.

## The path search

- `[exe]` The map is a grid of 50 × 50 tiles of 512 (tiles 7..56 each way),
  built round the acting pig where it stands, once per decision, and every
  search of the decision runs on it and sees what the one before it left
  (`ai/path-search.md` § The grid at 0x51D7C8, § What it leaves in the grid).
  `lib/game/searchGrid.ts`, built from the map's tile flags and records by
  `lib/game/aiGround.ts` (`pathObjectFor`).
- `[exe]` Walls, water, type-0xB ground, mines and the grid's rim block. The
  commando and the heroes (ranks 4, 14..16) wade the water in a game of one
  player, at four times a dry tile's cost, and never start a leg on it;
  everyone but the commando, the engineers and the two top heroes forgets a
  lone mine tile and thickens a mine field (`ai/path-search.md` § Building
  it, 0x461F12..0x461F50, 0x46206A..0x46218D).
- `[exe]` A pig on the grid's outermost row or column, or past it, gets its
  grid like any other, and the turn goes on. Its own cell is open; past the
  first or last row nothing of the grid is reached from it. The words lie row
  after row, so past the first or last column the pig opens a cell of the row
  beside, and the ground inside is reached from there. The grid's own cells
  come out as the exe's fill leaves them: that fill runs on over the game's
  other memory, which leads nowhere back, but a word past the last row takes
  one of its 128 seeds (`ai/path-rim.md`, 0x462750, 0x462330).
  `lib/game/searchGrid.ts`, `fill`; `unit/searchGridRim.spec.ts`, and OASIS in
  `e2e/002/machine-soak.spec.ts` (#1335). What the exe's fill does to that
  other memory is not read (§ What is still open there), and nothing of it is
  built.
- `[exe]` Every tree, bush, stump and other piece of scenery, every PROPOINT
  and drum, and every other pig, vehicle and building fences the grid with a
  ring of its corner radius plus 128: under about two tiles across that is
  the four tiles about half a tile out from it along x and z, larger a hollow
  ring. The pig walked to is never ringed; a pig with two marks on its own
  tile cannot set off (`ai/path-search.md` § What marks a cell, § One
  object's mark, § The start cell). Which record takes which arm is
  `lib/game/searchMarks.ts`, by the name table's groups.
- `[exe]` A bridge piece under the pig's feet makes its tile ground; the end
  and middle pieces still fence a ring; an end or middle piece more than the
  pig's corner radius over its body is no obstacle (`ai/path-search.md`
  § What marks a cell, 0x461D43, 0x461D82). `unit/searchGrid.spec.ts`, on a
  river with one piece over it.
- `[exe]` On a field the battle has changed, a pig is in the way while it is
  drawn: alive, and also while dying, the corpse lying until it is marked and
  then playing out its death. Dead, gibbed, hidden, inside a vehicle or building
  or aboard the airship it is not; a hidden pig's decoy fences the grid like
  any scenery, at the box its kind is built with, and a dead pig's crates do
  not (`ai/path-search.md` § The other pigs, 0x462530, 0x4682C0;
  `objects/breakable-box.md`, 0x48D2CB). A mine that has gone off is ground
  to every grid built after it, and one a sapper bedded is a mine: the grid
  reads the live tile flag `Map::SetMine` writes (§ A mine that has gone off,
  0x4A6F00). So do the choosers' tile tests, which read the same byte — the
  lob's spot (0x449CDD), the high ground (0x447380, 0x44752E), the shot's
  line (0x44876C) and the step back (0x44AA7F): a spent mine's tile is open
  to them too (`lib/game/aiGround.ts`, `oraclesFor`;
  `unit/searchField.spec.ts`, #592). A floor or roof of the `S1` and `ST` sets is no obstacle as the
  map places it, and rings once loose: the hit that takes it under 40 of its
  60 points and gives it 15 back (0x48DBE7, [scenery-damage.md](scenery-damage.md)),
  or knocked loose (0x4A97EC); never on CAMP and DEMO, whose floors carry the
  fixed bit and take no damage (§ Which floors and roofs are rings,
  0x461D28). The battle hands the brain all of it with every ask
  (`lib/game/pathField.ts`, the piece's own `atRest`); `unit/searchField.spec.ts`,
  `unit/pathField.spec.ts`.
- `[exe]` A floor or roof is knocked loose by the wall under it going, among
  other things (0x4A9720; [loose-scenery.md](loose-scenery.md) § What knocks one
  loose).
- `[exe]` A dead pig's boots are a breakable of kind 1 that the object
  switch sends to the scenery arm when the grid is built: a ring of
  ⌊1.4 × 64⌋ = 89, the larger half-extent of the box 64 × 64 × 128 their kind
  is built with; boots left after the grid is built are not on it
  (`ai/path-search.md` § The other pigs, 0x461DE4; `objects/breakable-box.md`,
  0x48D2EA..0x48D2F6). The battle hands the brain the boots standing with
  every ask (`lib/game/pathField.ts`, `built`), and `builtMarks`
  (`lib/game/searchMarks.ts`) rings them as it rings HIDE's decoys;
  `unit/pathField.spec.ts`, `unit/searchField.spec.ts` (#591).
- `[exe]` The search tries the straight line first; when it is blocked, a
  depth-first search of steps of two tiles (one beside a run of three deck
  tiles), at most 31 cells deep, for a route of at most two runs along the
  axes and a clear line to the goal (one run and the line on the retry). The
  cheapest route of every depth wins; a route starts at the middle of the
  pig's own tile and turns at tile middles. With none, the last cell entered
  whose line to the goal was cheaper than the pig's own is the nearest point
  (`ai/path-search.md` § The search). `lib/game/pathSearch.ts`, pinned
  against the exe under xemu by `unit/pathSearch.spec.ts` and against the
  port on ESTU by `e2e/002/computer-walk.spec.ts`.
- `[exe]` The bounds test before the search refuses every goal inside the map,
  and the clamp before it keeps every goal inside: the search never runs, the
  walk fails on its first step and the pig fires from where it stands or drops
  its plan (`ai/walk.md` § The refusal, 0x461AD8..0x461B0F;
  `lib/game/pathSearch.ts`, `exeBounds`).
- `[exe-fix]` The walk's patch turns that test the right way round, so every
  goal inside the map is searched ([exe-fixes.md](exe-fixes.md);
  `lib/game/walkPatch.ts`, `passesBounds`).
- `[exe]` A search ends once 71 to 80 ms of the machine's real time have
  passed: it gets 8 hundredths of the battle clock, and every cell it enters
  moves the clock by the real time since the last, at most 200 ms, so a cell
  under 10 ms still counts (`ai/path-search.md` § The budget,
  0x461B1E..0x461B27, 0x481140..0x4811A0). Once the clock is at the budget
  every cell is refused (0x4638C6..0x4638D3): each depth after answers
  nothing at its first cell, and the search answers the cheapest path found
  so far, or none, with the nearest point; with none the walk does what it
  does with no path. `lib/game/searchClock.ts` and `lib/game/pathSearch.ts`,
  `unit/searchClock.spec.ts`, `unit/pathSearch.spec.ts`,
  `unit/grunt.spec.ts`.
- `[exe]` So how far a search gets is the speed of the machine it runs on:
  the line test run at every cell steps one world unit at a time, and the
  longest opening search takes about 3.6 million steps on ESTU and 19 million
  on OASIS (`ai/path-search.py`). The brain's process moves the clock by its
  own real time (`src/brain/`); a headless battle runs every search to its
  end, as the exe does on a fast enough machine and as the port it is checked
  against does, so the same seed plays the same.
- `[exe]` A search never stamps the clock as it begins: its budget is the
  clock as it stands + 8 (0x461B1E..0x461B27), so its first cell counts all
  the time since the last stamp, the previous search's last cell (0x481194)
  or the end of the battle driver's last pass (0x47FC66). The step's think
  and plan, the grid and its rings, and the work between two searches of one
  step (a chooser's, then the walk's) all count against the budget. In the
  brain's process one decision is the pass: the clock is stamped once as
  `decide` starts (`src/brain/`), `unit/searchClock.spec.ts`,
  `unit/pathSearch.spec.ts`.
- `[exe]` In the exe the first cell of a search also counts again the time
  from the driver's last stamp to its pass's head, chiefly the picture the
  last pass drew: the head adds it to the total without re-stamping
  (0x47FA42..0x47FAA6). That is left out: the brain's process draws no
  picture, and its pass, a decision, has no head before its stamp.

## The walk to shoot

- `[exe]` A pig that means to shoot walks first only from outside a building,
  once a plan, and not as a GUNNER, BOMBARDIER or PYROTECH on foot in a game
  of one player (`ai/walk.md` § The shot's walk, 0x445B53..0x445B70, the flag
  0x44586F..0x4458A7). `lib/game/shotWalk.ts`, `walksToShoot`; the flag is
  `isHeavyFamily` in `lib/game/heavyFamily.ts`. Neither skipped walk writes
  the walked byte `[ai+0x47C]`: the family's walk after a failed aim reads it
  ([computer-plan.md](computer-plan.md) § When a plan cannot be done).
- `[exe]` Where it walks is the first of the exe's choosers to answer, in
  the exe's order (`ai/walk.md` § The shot's walk, 0x447B6A..0x447D07;
  `lib/game/shotWalk.ts`, `shotPoint`):
  1. the line of the side's last shot, always first (0x447B7D);
  2. the map script's fallback spot (0x447BD4), which in a game of one player
     puts its own spot in place of the line's whatever it answers, so a pig
     with a spot walks there whenever the line found a path;
  3. within 4096 of the target, a lobbed shot's spot, and any other shot is
     fired from where the pig stands (0x447C02..0x447CFF);
  4. farther, the advance for a pig after the pig it last dealt with (not a
     medic, 11..13) or in a vehicle (0x447C2C..0x447C87); else on an odd
     re-think count the line again (0x447C8C..0x447CA5), and on an even one
     the class table at 0x447D90: ranks 0..7 the advance, 8..10 the high
     ground, 11..13 the advance with a healing skill (17, 33, 52) and the
     line without, 14..16 the line under 50 points and the advance from 50
     (0x447CAC..0x447CF4).

  The test before the class table reads a counter, `[pig+0x7C]`, that the
  line has just set to 1 on both its paths (0x448844), so its even arm, the
  line, is never taken there and the counter is not kept. Nothing chosen,
  the shot is fired from where the pig stands; a point chosen, the walk's
  own search takes it there, and it then turns to face the target and fires
  from wherever the walk ended, whatever the range.
- `[exe]` The line of the last shot: the bearing the side last aimed on,
  turned (count mod 7 + 2) × 128, at most 1024, to the side the brain's roll
  says, and two thirds of max(5, (8 − count mod 7) × 3) tiles out — 8192 at a
  turn's first think — stepped on by the same length while its tile is water,
  a wall or a mine, until a step is clamped to ±0x2DFF; then the path search,
  (4, 1) and (3, 0), and with no path the nearest point the search came and
  "no" (`ai/walk.md` § The choosers, 0x448570; `lib/game/shotLine.ts`). The
  bearing is the side's, kept the whole battle (`ai/walk-state.md`
  § `[ai+0x116]` before the side's first aim): the aim leaves the solver's
  bearing, `1024 − atan2(dx, dz) · 4096/2π`, turned by its error
  (0x41571D..0x415767, 0x446F85..0x4470E0; `lib/game/walkMemory.ts`).
- `[exe]` The advance picks the point a third of the way along its path to
  the target — the straight line's third, a longer path's waypoint ⌊2n/3⌋
  from the target, the nearest point with none (`ai/walk.md` § The choosers,
  0x447DC0; `advancePoint`, `lib/game/thirdOfTheWay.ts`).
- `[exe]` The re-think count `[ai+0x4FC]` is 0 at the turn's first think and
  one more at every re-think, back to 0 when a re-think finds the pig 5120 or
  more from where the count last started (`ai/walk-state.md` § `[ai+0x4FC]`,
  0x444576, 0x444746, 0x44461A..0x4446BC). The place is kept as the exe's
  three words, x, height and z each made whole, and measured in three
  dimensions, truncated (0x44458D..0x444615,
  0x44465D..0x4446AE, 0x44E850). In the brain each listing of the turn after
  its first, a plan given up or dropped included, is a re-think
  (`lib/game/walkMemory.ts`, `thought`).
- `[exe]` That restart keeps the target: it calls the picker (0x444632),
  but the picker answers nothing there, its byte `[ai+0x110]` cleared at the
  re-think's start (0x444716) and set again only after the call (0x4446E0;
  0x448F79..0x448F8B). So a pig carried 5120 or more re-thinks on the pig it
  was after, hidden, a friend or dead alike (`ai/rethink-long-move.md`;
  `ai/dying-target.md`; [exe-fixes.md](exe-fixes.md)); the brain keeps its
  target across every re-think, a dead one's last body included
  (`lib/game/grunt.ts`, `bodies`). The arm's `[pig+0x7C]` = 1 (0x4446B5) is
  not kept: the field's one reader in the controller, 0x447C2F, always finds
  1 written there just before by 0x448844 (`ai/walk-state.md`
  § `[pig+0x7C]` and `[pig+0x80]`).
- `[exe]` The pig a pig last dealt with, `[pig+0x80]`, kept the whole battle:
  the crate's arm writes the target its picker took (0x445464), and a SKIP
  TURN writes its target, no one with the list run out (0x44183F, 0x44A023),
  only when a plan's arm ran the turn out and handed the request for 65 to
  the turn's tail (0x441817..0x44183F; `ai/skip-turn-dealt.md`). The
  turn's first think listing nothing, its own re-think and give-up, the late
  drop, a laid charge's re-think and a HIDE leave it as it was
  (`ai/walk-state.md` § `[pig+0x7C]` and `[pig+0x80]`; `armAnswer` in
  `lib/game/grunt.ts`).
- `[exe]` The exe's turn writes its target there too, giving it up the
  second time it runs out of plans (0x441753..0x44175F;
  [computer-plan.md](computer-plan.md), `dropPlan` in `lib/game/grunt.ts`).
  Kind 0x20000's aimed steps write it too, the target, until FIRE is pressed
  (`ai/late-drop.md`, 0x4457F3..0x44580F; the late drop below).
- `[exe-fix]` Two fields the order reads before the exe ever writes them get
  the values their readers and writers name ([exe-fixes.md](exe-fixes.md);
  `ai/walk-state.md` § What the two early reads expect): under the walk's
  patch, before the side's first aim of the battle the line's bearing is the
  one from the pig to its target, so the first walk sets off toward it
  (0x448598); and a pig that has dealt with no one has `[pig+0x80]` at 0, the
  exe's own "no one", so the first test never takes it for "the same target"
  (0x447C3C), which is what the core's unwritten field answers too.
- `[exe]` A lobbed shot (skills 19..34, 39..44, 47..49) within 4096 walks to
  the lob's spot first: of the eight directions round the target, those whose
  tile 3584 out (5120 for 31 AIRBURST or from a vehicle) is inside tiles 9..55
  and neither water, a wall nor a mine, one at random off the brain's stream;
  the spot 4096 beyond the target that way, clamped to ±0x2DFF; and a third of
  the way there as the advance takes it. With no direction open it fires from
  where it stands (`ai/walk-choice.md` § The lobbed shot's spot, 0x447FD0,
  0x449BE0; `lib/game/lobSpot.ts`).
- `[exe]` The high ground, the chooser of a SCOUT, SNIPER or SPY beyond 4096
  on the class table's turn: the highest open tile two to six out, the climb
  from one tile past it along the axes for at most eight steps, the start
  itself when the top is within 1536, the pig's own place when the climb never
  tops out (`ai/walk-choice.md` § The high ground, 0x448250, 0x447280,
  0x447460; `lib/game/highGround.ts`).
- `[exe]` The map script's fallback spot, in a game of one player: the tile
  `Map::Load` gives a marker's pig (field 28 bit 4, field 14 not 1 or 7..13,
  fields 25 and 27), taken on the pig's first turn, under 30% health, or under
  50% from a game turn field 15 names; once taken every turn after; a pig with
  none taken under 30% to the point the line of its last shot left
  (`ai/walk-choice.md` § The map script's point, 0x448440, 0x4A61B2..0x4A6224;
  `lib/game/fallbackSpot.ts`). The spot goes to the pig its marker builds,
  and the game counts the turns each pig ends and the handovers,
  `[game+0x40C]` (0x48F726..0x48F72D, 0x496609; `lib/game/game.ts`,
  `fallbackOf`, `handovers`); the chooser's take is the brain's, kept the
  whole battle (`lib/game/walkMemory.ts`).
- `[exe]` The choosers read the map's cells as the exe does: the tile flag
  byte, and the stored height of the tile's low-x, high-z vertex, and the
  ground between them by `Map::SampleHeight`'s own integer sums (0x4A5140;
  `lib/game/mapCells.ts`).

## The walk

- `[exe]` Once an exe frame the walk looks at the waypoint it is making for:
  within its radius + 15 it takes the next, past the last it is there. More
  than 128/4096 off its facing it turns on the spot at the keys' full rate;
  more than 64 off, or more than 32 within 64 of the waypoint, it turns
  only, at a quarter of the error a frame; otherwise it walks, at full speed
  until the last stride before the waypoint and slower inside it
  (`ai/walk.md` § The walk: 0x444920, § The request). `lib/game/
  computerWalk.ts`, carried out by the hands (`lib/game/actuator.ts`, the
  `walkPath` order) through the same walk and turn the keys drive.
- `[exe]` The hands write the walk's word once an exe frame and hold it to
  the next, and the battle steps it once a battle frame whatever the drawing
  does (`docs/facts/time.md`, `scale/frame-rate.md`, 0x48F02B). So the app's
  input layer stills the player's controls once, on the first frame of the
  machine's turn, and writes nothing after: stilled every frame, it wrote
  over the word between the hands' writes and the walk took about three times
  its battle frames (`input/battleInput.ts`; `[measured]` senyaak/pigs-of-worldwar#621,
  `e2e/002/machine-input.spec.ts`: LIBERATE's first walk to shoot, 961 steps
  under the app's poll as headless).
- `[exe]` A frame that walks and gains nothing on the waypoint counts; five
  end the walk where the pig stands (0x444C51..0x444C8A).
- `[exe]` The stride the walk slows over is the pig's walk step, its grant
  × 64 / 16, two thirds of it at 25 points or less and a third at 10 or less
  (0x46A9B0; `walkStep`).

## A blow's walk and a crate's

- `[exe]` A blow (kind 2) measures its target flat, x and z in whole units:
  300 or more off (the squared distance 0x15F90) the pig walks to the target
  with radius 200, once a plan; nearer it only turns to face it, and facing
  is there (`ai/executor-arms.md` § The arms, 0x444CF0: 0x444EB7..0x444EF6).
  Past its walk the walk answers "there" at once, so a pig the walk left 300
  or more off strikes from there, and on the step the walk ended the pig
  strikes as it stands; after that a pig nearer than 300 faces first
  (0x444EF9). There, a target more than 300 apart in height is given up for
  the next plan; else the
  skill is taken in hand and the blow struck (0x444F10..0x444FB8). No path is
  given up the same way. `lib/game/blowWalk.ts`, the blow rungs of
  `lib/game/grunt.ts`.
- `[exe]` A crate (kind 0x40) walks to the crate's own x and z with radius
  20 (0x445434). Once
  its side has been handed a crate since the turn's think (`[ai+0x4E0]`,
  0x4653F8, 0x4659F7) it is there without walking (0x4453DD). There, it takes
  a new target off the picker 0x448F70(pig, 0) and thinks again with every
  kind but the crates, the mask 0xFFBF (0x44544B..0x445489); the re-think's
  answer is the arm's, and its plan runs from the next step. No path gives the
  crate up for the next plan. `lib/game/crateWalk.ts`, the crate rung of
  `lib/game/grunt.ts`.
- `[exe]` Every walk is the walk 0x444920's own search to its point and the
  walk above (`lib/game/walkOrder.ts`); the remake's route and its corners
  walk nothing of the computer's any more.
- `[exe]` The crate code sets `[ai+0x4E0]` for a computer's side when that
  side is handed a crate (0x4653F8, 0x4659F7; `ai/executor-arms.md` § The
  arms). The brain sets its own the same way, from what it sees: the exe
  marks the side whose turn it is, whichever pig takes the crate
  (0x4659E0..0x4659F7), one thrown through it too (`lib/game/battle/crateMeeting.ts`),
  and a crate or a drum that goes up in that turn sets it as well
  (0x4653E1..0x465409; [pickup-damage.md](pickup-damage.md)), so a crate gone
  since the brain's last decision, or a pickup gone up since it
  (`Scenery.bursts`), is one handed to its side (`handed`,
  `lib/game/grunt.ts`).
- `[exe]` Only that one re-think leaves the crates out: every later one
  lists them by its own mask, the give-up's 0x2043 among them
  (0x44519D..0x4451AD, 0x44532D..0x44533D; the give-up 0x449FC0), so a pig
  may take a crate again after a plan gives up. A crate listed once the side
  has been handed one is there at once, and re-thinks without walking
  (0x4453DD). `[ai+0x4E0]` lasts until a fresh think clears it (0x444380, at
  0x44454C).
- `[exe]` There the crate's arm writes the new target into `[pig+0x80]`
  (0x445464), which the order of the shot's choosers reads (§ The walk to
  shoot), and clears the shot's walk flag `[ai+0x47C]` (0x44546C), so a shot
  after it walks again though one walked earlier in the turn.
- `[exe]` …and writes the skill just picked up, `[ai+0x4E4]` (0x445473..0x445478),
  before its re-think, which already prices it ([computer-plan.md](computer-plan.md)):
  0x449DE0 answers the skill of the first slot that differs from the copy
  0x449D90 took on the arm's first call (0x4453D8), so a skill new to the pig
  answers, one it already had answers nothing, and a crate there at once
  answers nothing (`weapons/suicide.md` § `[ai+0x4E4]`). A fresh reset zeroes
  it (0x444552). `lib/game/crateGain.ts`, `picked` in `lib/game/grunt.ts`.
- `[exe]` **A heal, kind 0x10** (0x446BF0; `ai/executor-arms.md` § The
  arms): 17 MEDIC DART and 33 MEDICINE BALL run the shot's arm, walk and aim
  and all (0x446C5E..0x446CA7); 52 HEALING HANDS runs the blow's, walking up
  and striking (0x446C6B..0x446C7A). `lib/game/grunt.ts`.
- `[exe]` **After 52's strike the turn goes on**: the heal's arm counts the
  press, `[ai+0x45C]`, and clears the blow's `[ai+0x460]` (0x446C77..0x446C98).
  From then on, each exe frame: while the pig may not act (`Pig::MayAct`
  0x467A10, [weapons/may-act.md](weapons/may-act.md)) it stands (0x446C08..0x446C18); under 1536 (0x600) from the friend,
  measured in 3-D, it steps back (0x446C1B..0x446C32); from 1536 it takes the
  head of the enemy list as its target and thinks again with 0x2053, the
  shots, blows, heals, crates and special kit (0x446C3C..0x446C54;
  `ai/executor-arms.md` § The arms, 0x446BF0). `lib/game/healArm.ts`, the
  heal's rung of `lib/game/grunt.ts`, `mayAct` in
  `lib/game/battle/machineFacts.ts`.
- `[exe]` **Every arm's `mayAct` is the whole gate**, the one the player's
  press asks: the hand, its draw, the air, the landing, the wall, the water
  and the attack under way (0x467A10..0x467ABD;
  [weapons/may-act.md](weapons/may-act.md)).
- `[exe]` The arm's test of the count for a third press (0x446C93) is never
  met: the arm reaches the blow only with the count at 0 (0x446BFE..0x446C00)
  and every reset clears it (0x444409), so the hands are laid on once a plan.
  17 never steps back, as the fire does not count an unaimed weapon's press
  (`ai/fire.md` § 6, 0x448E54), and 33 is excepted by name (0x446C02).
- `[exe]` **The step back** (0x44A9E0, `ai/executor-arms.md` § The arms):
  with the pig's own tile water, a wall or a mine it thinks again with the
  blows alone, 2, which on a friend lists nothing and so takes the head of the
  enemy list (0x44A9F5..0x44AACC); otherwise BACK when the tile 768 straight
  behind it is open, and BACK with a turn when it is shut, LEFT or RIGHT by a
  coin each reset tosses (0x44AADB..0x44AC04, 0x444481..0x4444A0). The brain
  tosses the coin on the first step back after a reset, off its own stream,
  and keeps it to the next. `lib/game/stepBack.ts`; the hands' `stepBack`
  order holds the keys one exe frame and the seat asks again with no mull
  (`lib/game/actuator.ts`, `mullBefore` in `lib/game/battle/machine.ts`).
- `[exe]` **A mine or a charge, kind 0x2000 with 35..38** (0x446010,
  `ai/executor-arms.md` § The arms): the goal is the target, as no charge's
  record carries a point; nothing laid, the pig walks to it with radius 340
  (0x154, 0x446242). On the PC the walk is refused and the plan dropped
  (`ai/aim-flight-awake.md` § A charge: never, on the PC), so the computer
  never lays one; the specs switch the walk patch on. There, it asks for the
  skill and presses FIRE once `Pig::MayAct` lets it, counting `[ai+0x45C]` and
  marking the charge laid (0x446342..0x446392); 35 MINE alone waits a step
  after the press and presses again on the next (0x4463A4..0x4463D0).
  Laid, under 3072 (0xC00) from the goal, measured in 3-D, it steps back,
  never testing its own tile (0x44624B..0x44626C); farther, while the
  charge's wait runs (`[game+0x519]`, from the plant to the turn's end,
  `turns/kept-turn.md`) it stands (0x446275..0x446287), for the whole four
  seconds; the distance is asked before the wait (0x446260 before 0x44627B),
  so under 3072 it steps back with the wait running too; with none running it
  sets the target aside (`[ai+0x3C8]`), takes the head of the enemy list and
  thinks again with 0x2043 (0x446289..0x4462AD). `lib/game/chargeArm.ts`,
  its rung in `lib/game/grunt.ts`, `chargeWait` in
  `lib/game/battle/state.ts`. This replaces the remake's own flee from a
  planted charge, a route out of its rim that the exe has no reading for.
- `[exe]` **The pig set aside** is no enemy to any test that reads
  `[ai+0x3C8]`: the picker, the enemy list, 18's count and a building's
  enemy sum; the crowd count does not read it. It is the side's, and the
  side's next fresh think builds its list with it before clearing it
  (0x4444BA, 0x444582), so it outlives the turn. `WalkMemory['aside']` in
  `lib/game/walkMemory.ts`.
- `[gap]` The exe's word for the step of that far re-think is the record's
  heap address (0x4462B2), which no static reading gives; the brain presses
  nothing on it (the read: senyaak/pigs-disasm#883).
- `[exe]` **There in a swimming clip** (5, 6 or 0x4A, 0x470160 at 0x4462E6)
  with nothing laid, the arm calls `Pig::MakeForShore` on its own pig, raises
  `[ai+0x500]` and answers 0, no input (0x4462FD..0x44630C); while the pig still
  swims with the latch up it answers 0 again (0x4462F5 → 0x4463B9); out of the
  water it turns to face the target and clears the latch (0x446317..0x44633F),
  then asks for the skill and presses FIRE where it stands. The call is the
  water's own search and walk: eight rays to the nearest dry tile, the pig put
  in state 2 to its centre (`water/notes.md`, 0x472DD0..0x473308), which its
  own update walks in any mode and turn, out on the first step on dry ground
  inside the box (`terrain/boundary.md`, state 2), or dead on the spot when no
  ray finds a tile (lib/game/noShore.ts). The turn runs on and stays the pig's.
  The brain's order `shore` (`lib/game/orders.ts`), `makeForShore` in
  `lib/game/walkHome.ts`, its rung in `lib/game/grunt.ts`;
  `unit/shoreWalk.spec.ts`. Met only with the walk patch on: the shipped walk
  is refused before any water.
- `[gap]` A pig whose class drowns never reaches that step: the brain's own
  shore rung, which stands before every arm (`lib/game/grunt.ts`, "IN THE
  WATER a non-swimmer has exactly one thought"), walks it out by a ring search
  of its own first. The rung cites no reading: #1354.
- `[exe]` No plan is ever of kind 4: the scorer gives kind 4 no price
  (0x442609..0x442623 → 0x443F67) and keeps only a record priced above 0
  (0x443F85; `ai/skill-choice.md`, "Kind 4 has no arm in the scorer"), so its
  arm 0x445DB0 never runs, on the PC or with the walk mended. Not built.
- `[exe]` **Into a building, kind 0x80** (0x444FE0..0x445121,
  `ai/executor-arms.md` § The arms): in the plan's own building a tent or a
  shelter gives the target up (0x43F930, 0x445057); a gun or a pillbox turns
  to face the target, a pillbox takes the head of the enemy list, and both
  think again with 0x2043 (0x445013..0x445047). Elsewhere, with the door scan
  naming the building it asks for 61 BUILDING INOUT without a step
  (0x445065..0x445072); otherwise it walks to the building's place with
  radius half its shape's size, and "there" gives the plan up for the next
  (0x4450EC..0x445116). `lib/game/boardArm.ts`.
- `[exe]` **Into a vehicle, kind 0x200** (0x4451C0..0x4452B6): in any vehicle
  it turns to face the target and thinks again with its shots, 1
  (0x4451CF..0x4451F2); with the door scan naming the vehicle it asks for 60
  VEHICLE INOUT, or waits while something is in hand (0x445200..0x445222);
  otherwise it walks to the vehicle's place with radius 0, and "there" keeps
  the plan (0x4452AB). `lib/game/boardArm.ts`.
- `[exe]` Both arms ask the door scan before the walk on every exe frame
  (0x445065, 0x445200). So the walk ends on the frame the scan names the
  mount, and the arm asks for the door from where the pig stands: a pig
  walking up to a building is in reach once it is within 1024 and facing it.
  The brain's walk carries the mount it watches for (`walkPath`'s `door`,
  `lib/game/actuator.ts`). The door request is the `door` order. The battle
  takes the pig in through the mount the pig's own scan names
  (`askDoor` in `lib/game/battle/doors.ts`). The rungs are the board rungs of
  `lib/game/grunt.ts`. The map's buildings and ground vehicles are in the brain's
  facts (`mounts` in `lib/game/battle/machineFacts.ts`), and kinds 0x80 and
  0x200 are priced (`lib/game/plan.ts`).
- `[exe]` On the PC the walk is refused, so a pig whose door is not already in
  reach gives the plan up for the next at once (`ai/executor-arms.md` § What
  the player sees). The specs switch the walk patch on to pin the walk.
- `[exe]` A plan whose building or vehicle has been destroyed since the think
  keeps a pointer to the freed object. Its in-it and door tests cannot hold,
  since the finish puts every occupant out and clears every door answer naming
  it (0x43F670, 0x43F68F, 0x49A1A0), so the arm goes to the walk, which on the
  PC refuses every goal: the plan is dropped for the next (0x4416E4). Kind 0x200
  with the pig already in a vehicle faces and thinks again without reading it
  (0x4451CF). `ai/plan-mount-freed.md`; `freed` in `lib/game/boardArm.ts`. The
  walk patch drops it the same ([exe-fixes.md](exe-fixes.md)).
- `[exe]` **`[ai+0x4F8]`, the map script's point taken.** Every walk of
  0x447A50 that asks the map script's chooser writes its answer there
  (0x447BDB): set when the chooser took the point and found a path to it,
  which only a game of one player can, clear otherwise. A fresh reset clears
  it (0x444380 with 0, 0x44456A), and kind 0x80's price reads it
  (`ai/scorer-arms.md` § The byte `[ai+0x4F8]`; `scriptPoint` in
  `lib/game/grunt.ts`, `lib/game/plan.ts`). The walks of kinds 0x100 and
  0x400 write it and do not test it.
- `[exe]` **The shot's walk ended with the byte set** (its −1 or −2,
  0x445B8D..0x445BD6): the byte cleared, and instead of the aim the pig thinks
  again, about the buildings alone, 0x80, when a building stands within 1536
  of it (0x44A2C0, 0x4A8800 at 0x600 or less, any building whatever its side
  or room), otherwise with 0x2043. **Kind 0x10000's walk** ending with it set
  (its −1, 0x4448DB..0x4448F7) clears it and thinks again with 0x80.
  Either re-think meets the byte clear. `lib/game/scriptPoint.ts`, the shot
  and target rungs of `lib/game/grunt.ts`. With the walk refused on the PC
  the chooser never finds its path and the byte is never set, so these run
  only with the walk patch on ([exe-fixes.md](exe-fixes.md)).
- `[gap]` 61 asked from inside a vehicle would run the building's arm in
  state 3, which is not read. No arm asks it, since a pig in a standing vehicle
  prices every building 0 (`lib/game/mountTerms.ts`). The battle throws if it
  is ever asked. The read is senyaak/pigs-disasm#424.
- `[exe]` **What a search leaves unringed besides the acting pig and what it
  sits in is `[ai+0x108]`** (0x4625FA, `ai/path-search.md` § The other
  pigs): the pig a shot's, a blow's or the advance's walk goes to, the
  building or vehicle the walk into it goes to (0x445080, 0x445230), and the
  one a pig is getting out of (below). The brain tells a pig from a mount
  there, since the battle numbers each from its own count (`SearchKeep` in
  `lib/game/pathSearch.ts`, `searchRings` in `lib/game/searchMarks.ts`).
- `[exe]` **Out of a building, kind 0x100, or a vehicle, kind 0x400**
  (0x445130..0x4451B4, 0x4452C0..0x445344; `ai/executor-arms.md` § The arms,
  `ai/inside.md` § Getting out). The plan names the pig's own mount. Sitting
  in it with nothing in hand the pig asks for 61 BUILDING INOUT or 60 VEHICLE
  INOUT from where it sits, with no walk and no FIRE (0x445175, 0x445305);
  with something in hand the arm answers 0 and the pig waits
  (0x44517F..0x44518E, 0x44530F..0x44531E). The door is the player's own way
  out (`askDoor` in `lib/game/battle/doors.ts`), and the seat asks the brain
  nothing while its clip runs (`lib/game/battle/machine.ts`).
  `lib/game/leaveArm.ts`, the leave rungs of `lib/game/grunt.ts`.
- `[exe]` While it sits, the arm writes the mount into `[ai+0x108]`
  (0x445138..0x445145, 0x4452C8..0x4452D5), so the mount is no wall in the
  walk out.
- `[exe]` **Out of it, the walk of a shot for the mount left**, 0x447A50
  (`ai/executor-arms.md` § 0x447A50 for kinds 0x100, 0x400 and 0x10000): the
  choosers of § The walk to shoot in their order, with the skill −1, so
  neither a lob's spot nor a medic's healing advance; the range test reads
  the target, but the advance goes to the mount, and within 4096 of it answers
  no point (0x447E69..0x447E85). A walk that gets there turns the pig to face
  the mount (0x447D57..0x447D5F). Then the pig thinks again the same turn as
  a pig on foot, with its shots, blows, crates and charges, 0x2043
  (0x44519D..0x4451AD). A point chosen sets the shot's walk flag `[ai+0x47C]`,
  so the shot after it does not walk; no point leaves it (0x447D07 →
  0x447AB2, 0x447D7A). Neither arm ever answers −2. `lib/game/leaveWalk.ts`.
- `[exe]` On the PC every search is refused, so the pig out of its mount
  thinks again on the step it is out, from where the door left it. The specs
  switch the walk patch on to pin the walk.
- `[exe]` The walk answers FORWARD at once for a pig whose feet are not down
  while the plan last dropped was of kind 0x100 (0x447A85..0x447AA0); the
  kind-0x100 arm never answers −2, so that is never met, and it is not built.
- `[exe]` A mount destroyed since the think is a freed object to the walk
  out, read only by the advance and the facing; on the PC neither changes the
  answer, and the pig thinks again where it stands
  ([exe-fixes.md](exe-fixes.md) for the walk patch).
- `[exe]` The aim's test flight comes before the weapon: the fire asks for it
  only once the pig faces (`ai/fire.md` § 3; [computer-aim.md](computer-aim.md)
  § The fire). So a pig in a gun or a pillbox whose line is blocked gives the
  plan up with nothing new taken in hand.
- `[exe]` The fire runs these arms with a shot's record for a gun or a hull
  that does not turn (0x448C72..0x448C94; [computer-aim.md](computer-aim.md)
  § The fire).
- `[gap]` The two other places that run these arms with a shot's record are
  not built: the roof test of a shot from inside a building or a vehicle
  (0x44596B..0x445990, 0x4459B3..0x4459D7; senyaak/pigs-of-worldwar#897).
- `[exe]` **The target once more, kind 0x10000** (0x4448A0..0x44491A;
  `ai/executor-arms.md` § The arms, kind 0x10000): the plan the turn's
  re-think makes the first time its list runs out
  ([computer-plan.md](computer-plan.md) § When a plan cannot be done). A pig
  in a building gives the target up, the give-up 0x449FC0(0)
  (0x4448A8..0x4448BF; `ai/kind-10000-inside.md`). Any other takes the walk of
  a shot toward its target, 0x447A50(record, 0) (0x4448C2..0x4448D1): the
  choosers of § The walk to shoot in their order with the skill −1, the
  advance to the target itself, radius 1, and a walk that gets there turns
  the pig to face the target (0x447D57..0x447D5F). Its −1 — there, no point
  or no path — clears the shot's walk flag `[ai+0x47C]`, so a shot may walk
  again, and thinks again on the target with 0x2003, its shots, blows and
  special kit (0x444901..0x444913). The arm never answers −2.
  `lib/game/targetArm.ts`, the target rungs of `lib/game/grunt.ts`.
- `[exe]` On the PC every search is refused, so the pig thinks again where it
  stands on the step the plan runs. The specs switch the walk patch on to pin
  the walk.

## The turn round it

- `[exe]` A computer turn opens with 1.5 s of nothing before the card is
  answered (`ai/walk.md` § The turn, 0x441571..0x44159F; `AI_START_SECONDS`
  in `lib/game/ai.ts`).
- `[exe]` **The late drop.** With 5 s or less of the turn left (8 inside a
  vehicle or a building), nothing in hand, FIRE not pressed for the plan and
  the pig not swimming, the computer gives up whatever plan it has, a walk
  included, for a re-think on what it can use from where it stands, and that
  step does nothing more (`ai/late-drop.md` § The gate, 0x44165C..0x4416CB).
  The drop's latch is cleared by every re-think, so any re-think later in the
  turn re-arms it (`ai/late-drop.md` § The latch, 0x44444D). `LATE_SECONDS` in
  `lib/game/ai.ts`; the brain's half of the gate in `lib/game/grunt.ts`, and
  the seat cutting an order still going in `lib/game/battle/machine.ts`
  (`lateDroppable`).
- `[exe]` The re-think lists, on its target, a heal of 17, 33 or 52 for a pig
  of its own side, or a shot of its kit's 6..32 (a mount's round inside) at
  an enemy, priced by nearness ([computer-plan.md](computer-plan.md) § The
  price of the late drop's list). The plan that comes of it never walks: the
  pig aims and fires from where it stands, and a gun shot whose test flight
  fails gives way to the next entry (`ai/late-drop.md` § A list: the plan that runs,
  0x4454A0). On foot with a mount's round of 39..49 it re-thinks the same way
  again (0x445578..0x445592).
- `[exe]` An empty list on an enemy ends the turn in SKIP TURN, asked for on
  the next step (`ai/late-drop.md` § An empty list, 0x4447CE, 0x44155A..0x44156E); on a pig of
  its own side the nearest enemy becomes the target and a think with the full
  mask follows, without re-arming the drop (0x4447B0..0x4447CB). `[gap]`
  HIDE in place of SKIP TURN for classes 8..10 on foot is
  [#595](https://github.com/senyaak/pigs-of-worldwar/issues/595).
- `[exe]` A medic whose plan is a heal on a friend drops it like any other,
  and its re-think lists the heals it carries on that friend. A heal with 17
  or 33 from where the pig stands is carried
  out as a shot at the friend; one with 52 HEALING HANDS is kept only when
  the exe's lobbed solver lands a grenade within 256 of the friend, and is
  otherwise given up for the next entry (`ai/late-drop.md` § 52 HEALING
  HANDS through the aim, 0x445724..0x445731, 0x44576A..0x44577E;
  `lib/game/grunt.ts`, `lib/game/lobSolver.ts`).
- `[exe]` **A kept 52 is never pressed** (an exe defect,
  [exe-fixes.md](exe-fixes.md)): the brain hands the fire 52 on the grenade
  throw's bearing and pitch, and the fire waits for the pig's aim to reach
  that pitch, which the aim of a weapon that does not aim never leaves 0 to
  do. The pig turns to the friend, takes 52 in hand and stands until the
  turn ends; a friend under 300 may first see it step back during the draw
  (`ai/late-drop.md` § The fire's pitch step, 0x46A940..0x46A942,
  0x448D3D..0x448DD7).
- `[exe]` **On foot the aim of a weapon that does not aim is 0** from its
  draw on and under every aim key: every skill whose record's `+0x15` is 0,
  which is 1, 2, 4, 35..38, 51..63, 65 and 66 (0x46E7E0..0x46E7EE, 0x46A8E0,
  0x46A942). Only the computer's fire ever asks that aim, and only with 52:
  no such weapon's shot, dial, pose or aim view reads it. In a vehicle or a
  building the mount has the aim (0x46A8A4..0x46A8D5). `lib/game/sights.ts`,
  `unit/aimless.spec.ts`.
- `[gap]` The give-up leaves the pig standing with SKIP TURN in hand,
  unpressed, when the last key the turn stored was FIRE (`ai/late-drop.md`
  § `[ai+0x440]` at the give-up's FIRE). That needs a re-think after a press
  with no other word stored since — the jetpack's landing, or a step back
  that finds the pig's own tile shut on the frame after 52's strike — and the
  brain keeps no stored word, so it always presses the card.
