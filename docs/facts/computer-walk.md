# The computer's walk

How a computer pig gets from where it stands to where it shoots from: the
exe's path search, the exe's walk, and the one defect fixed between them.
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
- `[exe-fix]` The bounds test before the search is the exe's turned the right
  way round, so every goal inside the map is searched
  ([exe-fixes.md](exe-fixes.md)).
- `[exe]` The exe ends a search once 71 to 80 ms of the machine's real time
  have passed: the search gets 8 hundredths of the battle clock, and every
  cell it enters moves the clock by the real time since the last, at most
  200 ms, so a cell under 10 ms still counts; only the first cell can count
  again time the battle driver's pass had already added (`ai/path-search.md`
  § The budget, 0x461B1E..0x461B27, 0x481140..0x4811A0, 0x4638C6..0x4638D3,
  0x47FA42..0x47FAA6). Whether that ends a search is the speed of the machine
  the exe runs on: the line test run at every cell steps one world unit at a
  time, and the longest opening search takes about 3.6 million steps on ESTU
  and 19 million on OASIS (`ai/path-search.py`), past the budget on a machine
  of a few hundred million instructions a second and inside it on a fast one.
- `[gap]` The remake's brain never reads the wall clock
  ([../ai.md](../ai.md) § The frame), so its search runs to its end, as the
  exe's does on a fast enough machine, and as the port it is checked against
  does. Whether the remake models a slower machine, a search cut after a set
  amount of work, is open:
  [senyaak/pigs-disasm#219](https://github.com/senyaak/pigs-disasm/issues/219).

## The walk to shoot

- `[exe]` A pig that means to shoot walks first only from outside a building,
  once a plan, and not as a GUNNER, BOMBARDIER or PYROTECH on foot in a game
  of one player (`ai/walk.md` § The shot's walk, 0x445B53..0x445B70, the flag
  0x44586F..0x4458A7). `lib/game/shotWalk.ts`, `walksToShoot`.
- `[exe]` Within 4096 of its target it fires from where it stands
  (0x447C02..0x447C0B). Farther, the advance picks the point a third of the
  way along its path to the target — the straight line's third, a longer
  path's waypoint ⌊2n/3⌋ from the target, the nearest point with none — and
  the walk's own search takes it there (`ai/walk.md` § The choosers,
  0x447DC0; `advancePoint`). It then turns to face the target and fires from
  wherever the walk ended, whatever the range.
- `[gap]` The exe tries the point along the line of its last shot (0x448570)
  always first, then the map script's point (0x448440), then the range test,
  and beyond 4096 the advance only on the class table's turn, the high
  ground (0x448250) on others (`ai/walk.md` § The shot's walk,
  0x447B7D..0x447CFF). Built here is the advance for every rank. The order
  waits on a reading of the state it switches on: who counts `[ai+0x4FC]`
  up, every writer of `[pig+0x7C]` and `[pig+0x80]`, whether 0x448570 sets
  `[pig+0x7C]` when it finds no path, and what `[ai+0x116]` holds before a
  side's first aim: [senyaak/pigs-disasm#218](https://github.com/senyaak/pigs-disasm/issues/218).
  0x448440, 0x448250 and 0x447FD0 are
  [#419](https://github.com/senyaak/pigs-of-worldwar/issues/419).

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
- `[exe]` A frame that walks and gains nothing on the waypoint counts; five
  end the walk where the pig stands (0x444C51..0x444C8A).
- `[exe]` The stride the walk slows over is the pig's walk step, its grant
  × 64 / 16, two thirds of it at 25 points or less and a third at 10 or less
  (0x46A9B0; `walkStep`).

## The turn round it

- `[exe]` A computer turn opens with 1.5 s of nothing before the card is
  answered (`ai/walk.md` § The turn, 0x441571..0x44159F; `AI_START_SECONDS`
  in `lib/game/ai.ts`).
- `[exe]` With 5 s or less of the turn left (8 inside a vehicle or a
  building) and nothing in the air, the computer gives up what it was doing,
  a walk included, once a turn, for a heal of its own side or nothing
  (0x44165C..0x4416B7; `LATE_SECONDS`, the seat in `lib/game/battle/
  machine.ts` and the late rung in `lib/game/grunt.ts`). The brain prices no
  heal yet, so it is nothing.
