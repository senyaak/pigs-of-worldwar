# The computer's aim

How far the computer's shot strays from the aim it worked out. Whom it shoots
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
