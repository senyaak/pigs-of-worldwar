# The map's limit, and a thrown pig's way home

- `[exe]` **The line is ±12288, the same on every map.** ±0x3000, compiled into the
  walk, a fixed inset of eight tiles. What a map builds on it varies, and 27 maps,
  ESTU among them, build nothing. `terrain/boundary.md`. `WORLD_LIMIT`,
  `lib/game/terrain.ts`. A pig that walks at it at a slant slides on along it
  ([walls-and-slopes.md](walls-and-slopes.md)).
- `[exe]` `[play]` **On a map that builds nothing there, the stop is invisible, as in
  the original.** On ESTU a pig walking out halts in open ground with nothing to show
  why. Play, asked whether something showed there in the original, 2026-11-28: "так
  екзе смотреть надо" — it is for the exe to answer, and the exe has nothing there
  (senyaak/pigs-disasm#32). If part of the edge is left unexplained, the answer is more
  reading, not a remake invention.
- `[exe]` **It holds one pig: the acting one, and only until its turn ends.** Every
  ±0x3000 test of a pig's own move sits behind that gate: on foot 0x478D32, in the air
  0x46D57D. In the air that pig is put at ±12256 and stilled, and falls from there
  (0x46D5B2..0x46D721). The air holds its height too: a body under −15000 is put at
  −14968 and one over 32766 at 32734, stilled the same way (0x46D638..0x46D693). Each
  height test of the line reads the body's height, 160 over the soles, truncated to a
  16-bit word (`ftol` 0x4AE390, `cmp ax`), so a body past 32767 reads low and is put
  under the map ([exe-fixes.md](exe-fixes.md)). The box the counter tests holds the same
  height, ±32766 (0x46CDA0, 0x46CDCC). `heldAtLimit`, `heightHold`,
  `lib/game/locomotion.ts`; `insideTheBox`, `lib/game/walkHome.ts`.
- `[exe]` `[play]` **A blast throws any pig past it.** No other pig is ever held, and
  a blow on the acting pig ends its turn at once (0x467C6B), so its own blast throws it
  out too. Play, 2026-08-26: "там можно чтобы взрывом отбросило за проходимую границу
  вроде - но потом обратно свин сам бежит."
- `[exe]` **Out there it stands fifty frames, on the ground, and then comes home.** The
  counter runs from the landing, 0x46CE84, about three and a half seconds. The acting
  pig goes only in mode 13 (0x46CE8D). Any hurt but one of exactly 0 restarts the
  counter, whatever its cause and even when the training ground's floor keeps the
  health where it was (0x467BF4, before the subtraction; 0x467B7F;
  `damage/hit-cancels-attack.md`), and a blow also ends a walk under way (0x467C47).
  `lib/game/walkHome.ts`, `unit/hitCancelsShot.spec.ts`.
- `[exe]` **Home is the water's own search**, `Pig::MakeForShore` 0x472DD0: eight rays
  of sixteen tiles, tiles outside the box skipped, a wall inside it ending the ray,
  water passed over, the nearest wins and its tile's centre is the target. A ray that
  found nothing still competes, so near the map's low corner the pig comes home in hops
  that double. `homeFrom`, `water/notes.md`.
- `[exe]` **The walk is its ordinary walk.** It turns on the spot at the driven pig's
  rate, then runs along the bearing at its own speed with its own wounded cycle, 16 a
  frame in water, 4 up a wall tile, and stops on the first step back inside on dry,
  clear ground (0x46DD22..0x46E10A). It cannot be wedged (0x46FF91). While the spot 64
  ahead is clear of every object and pig the step is taken whatever stands where it ends,
  and throws nothing (0x46AB36..0x46AC1B, 0x46B3E3..0x46B52C,
  `movement/pig-ground-step.md`; `wayIsFree` in `lib/game/locomotion.ts`). It only nudges
  what rests over the pig, as any walk does (0x46B647, `movement/walk-nudge.md`), which
  no walk here does yet: `[gap]`
  [#939](https://github.com/senyaak/pigs-of-worldwar/issues/939). Else an object
  is `TryMove`'s, step up and then sidestep (`movement/step.md`), and one it can do neither
  to ends the walk and it looks again; ground falling away is a fall.
- `[exe]` **It throws the pig it meets, and stays up.** Whichever of the two walks into
  the other, the one that is not walking home goes off its feet at 64 a frame, 45
  degrees up, along the bearing from the walking one, and loses one point (0x47751F,
  0x47752F). The walking pig is neither thrown nor hurt. It asks nothing about the pig
  met and counts nothing: one in the air is thrown again, its velocity replaced, on
  every frame they touch, and a corpse still lying is thrown and loses nothing
  (0x467AC9..0x467AE4). Of two walking home the one stepped into is thrown, and its walk
  is over before it could throw back (0x467C50). A pig that lands on the walking one's
  top is not thrown by it: the landing takes the walking pig's point and its walk first
  (0x477874). Two pigs neither of which walks home do nothing to each other (0x4778A1).
  `movement/walk-contacts.md`, `movement/pig-lands-on-pig.md`;
  `lib/game/battle/homeThrow.ts`, `unit/homeThrow.spec.ts`,
  `e2e/002/home-throw.spec.ts`. A vehicle it meets is tossed by the same arm
  ([vehicles/hull-and-world.md](vehicles/hull-and-world.md)).
- `[exe]` **If the pig it throws is the acting one, that pig's turn ends**: the point is
  a blow's, cause 0 (0x467C56..0x467C6B).
- `[exe]` **A pig swimming ashore is in the same state, inside the box as well**
  (0x4732E7..0x473302), so it throws the pig and tosses the vehicle or the loose piece it
  meets the same way. `unit/swimAshore.spec.ts`; the swim is [water.md](water.md)'s.
- `[gap]` The side of a pig under a canopy that such a pig touches is not built:
  [#1586](https://github.com/senyaak/pigs-of-worldwar/issues/1586).
- `[exe]` **The end of a turn waits for it.** `[0x537FC0]` is the first test of the wait
  (0x495288). `settling`, `lib/game/battle/waits.ts`, asks
  `walkHome.waiting()`. In the exe a blow on the acting pig is mode 13 at once; here it
  is `spent`, cashed on the quiet after it, so the acting pig is left out of the count
  until the beat runs, or the quiet would wait for a walk only the beat can start.
- `[exe]` **The search takes a tile only if nothing but the ground is in a box 256
  across, 256 deep and the pig's height tall, standing on the tile's ground at its
  centre.** For each tile a ray offers, the pig's box is made that size (0x472FA6..
  0x472FFA, put back at 0x473078) and the probe 0x478B80 sweeps it there, at
  `GetGroundY` (0x478BE0, 0x479860); a prop's box or another pig's in it refuses the
  tile and the ray goes on (0x478C4C..0x478C61, 0x47300E). The sweep meets only what is
  filed in the pig's own cell of the 2048 grid and the eight around it (0x406830), so a
  prop on a tile farther from the pig than that never refuses it
  ([exe-fixes.md](exe-fixes.md)). `terrain/boundary.md`, `movement/walk-off.md`,
  `movement/sweep.md`. `probeAccepts`, `lib/game/homeProbe.ts`; a ramp is met as its
  turned plank ([bridges-and-ramps.md](bridges-and-ramps.md)).
- `[exe]` **A pig standing in the water out there sets off after five frames.** The bite
  restarts the counter every frame, so the walk home starts from the water's own call of
  the same search: after more than five frames in it, not while mad, in any mode, and the
  acting pig in mode 13 only (0x47004A..0x470079, `water/notes.md`). It runs before the
  state switch, so the walk takes its first step that frame (0x46D799, 0x46DCE7), and the
  wait holds for it from its first frame in the water (0x47000D). On the training ground a
  wall still ends its rays, since it wears the swim (0x472F40, 0x470160). `walkHome.ts`,
  the same code that sends one ashore inside the box ([water.md](water.md)).
- `[exe]` **Past ±15871, or with its height's word outside ±32766, it dies at once,
  flying or not**, and so does a pig **still out after 500 frames**, walk or no walk,
  about 33 seconds (0x46CF10, the height at 0x46CF68 and 0x46CF94, 0x46CEDC against
  `[game+0x4E0]`, 0x1F4 written at 0x48F2F4). It is put back at its own cell first, which
  is where it stood a frame before, and comes apart there: no dying, the gib's bang
  (0x46CFF2, 0x46D076, kind 3). It is tallied as killed, and if it was the pig whose turn
  it was the turn is handed on; anybody else's death leaves the turn alone (0x46D02F..
  0x46D039). The test sits in the pig's own per-frame update, not in the flight.
  `offTheMap`, `lib/game/walkHome.ts`; `terrain/boundary.md`.
- `[exe]` **On the training ground the same arm puts it on the line instead**, x and z
  clamped to ±12288, alive, and a flight flies on from there (0x46D087..0x46D17C).
- `[exe]` **A search that finds no tile on any of its eight rays kills it on the spot**,
  the drowning's own end, with the turn handed on if it was acting (0x4730D5..0x47320F).
  No training-ground test stands in that arm, so it kills there too. It plays no dying,
  takes its kind off the wrong tile and is nobody's kill ([remains.md](remains.md)).
  `noWayHome`, `lib/game/walkHome.ts`.
- `[exe]` **A corpse thrown past ±15871 is killed again and comes apart.** The arm asks
  no health, and a corpse, still lying or playing its dying, is not among the states
  let out (0x46CEB6): it is put back at its own cell, the kill is tallied a second time,
  the acting pig credited and the side's counters raised (0x46D044..0x46D06C), and the
  gib's bang goes off there, its wait or its clip cut short (0x46D076). Its counter is at
  zero (0x46CE66..0x46CEAA), so a corpse inside ±15871 lies where it is however long, and
  raises no wait (0x46CE46). On the training ground it is put on the line and stays a
  corpse. `offTheMap`, `lib/game/walkHome.ts`; `claim`, `lib/game/corpses.ts`;
  `terrain/boundary.md`.
- **The AI's grid does not move with this.** `lib/game/pathgrid.ts` is derived from the
  line, which is why its plans sit on ±12032: the grid's own corner, not a map edge.
