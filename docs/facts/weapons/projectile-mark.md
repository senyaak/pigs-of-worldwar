# The mark over a projectile: "!" while a laid mine waits, a countdown while a fuse burns

- `[exe]` **The projectile prints over itself in two of its states and in no
  other.** The projectile's arm of the object draw (0x45E110, read to its
  `ret`) splits on the projectile's state (0x45E281..0x45E290): state 3,
  parked, prints a bare "!" (0x4D018C, 0x45E299); state 1, the fuse, prints
  `(fuse − timer) / 25 + 1` (0x45E2D5, the divide at 0x45E2E3..0x45E2EA) —
  whole seconds left, never 0 (`weapons/fire/mark-over-projectile.md`).
  `lib/game/projectileMark.ts`; `unit/projectileMark.spec.ts`.
- `[exe]` **Who wears which, off the rows.** The "!" is over a mine laid by
  skills 35/36 (kinds 38/39) from the click 25 frames after the lay (0x4369C6)
  until it plants at the turn's end, and over each of the MINE SHELL's five
  (kind 38) from 25 frames after its birth, in the air as on the ground
  ([../buildings.md](../buildings.md) § A big gun's shells). The countdown is over the grenade family,
  the medicine ball, both TNTs, a mine a pig set off (which reads 1 throughout,
  while the water takes it down too; [tripped-mine.md](tripped-mine.md)) and a
  laid mine the plant refused (0x43759D, 2 then 1). A mine a round set off is
  never in the fuse and shows nothing. A grenade reads 7 for one
  to eight frames, then 6 down to 1 a second each; TNT 6 for a moment, then 5
  down to 1; nothing at all during the arming count before either, nor on the
  one frame of state 6 before it goes off ([lob-fuse.md](lob-fuse.md)). Bullets,
  rockets and contact shells carry nothing (the same note, § Which projectiles
  are in state 1 or state 3).
- `[exe]` **It is drawn for everybody.** The draw reads no side, class, pig on
  turn or viewer (`weapons/laid-mine-draw.md`, 0x45E110): the other side sees
  the "!" over a mine laid in front of it.
- `[exe]` **White, in the plate's letters, one size on screen.** SMALL at its
  battle stretch, the colour bytes all 0xFF (0x45E2A8), anchored 100 units over
  the projectile's body's CENTRE (0x45E2CE, 0x45E324, 0x430E90), the point its
  model is drawn on ([projectile-models.md](projectile-models.md)). So a grenade lying on flat ground, its
  centre 63 to 70 up, wears it 163 to 170 over the ground, and a laid TNT 164,
  its box's centre being 64 up (`up` in `lib/game/projectileMark.ts`;
  `unit/projectileMark.spec.ts`). A mine's, laid or counting down, still hangs
  from the box's underside, 32 too low:
  [#1518](https://github.com/senyaak/pigs-of-worldwar/issues/1518).
  The glyph is built in screen pixels and its size
  never reads the depth: 24 of the 480 lines tall near or far, the "!" 4 wide
  and a digit 5 to 8, and the scope's zoom does not enlarge it. Its top edge is
  8 lines above the anchor's projection and its left edge on it (dll
  0x1000DE2C). `three/projectileMarks.ts`, letters from
  `ui/hud/markLetters.ts`; `e2e/002/projectile-mark.spec.ts`.
- `[measured]` **A laid TNT's countdown stands over the stick, not in it.** The
  stick is drawn 149 tall (`WE_TNT2`, y −154..143 at half size, stood on its
  lowest corner), so the figure's point at 164 is clear of it. At 82 it was
  inside the stick, which hid it: 0 to 3 pixels of it
  from nine eyes behind the pig that laid it, 0 to 500 over the mark, with the
  pig off the picture, and 108 to 123 from the same nine with the stick off it
  too (#1515).
- `[exe]` **The anchor sits half the glyph's width along world −x of that
  point.** The text's centring subtracts half the measured width — a whole
  divide — from the anchor's WORLD x before it is projected (0x43103E..0x431054
  on the x put there at 0x431B5A, carried into the 3D anchor at 0x431115; the
  note's § Where the anchor is), so it moves the point, not the glyph: 2 world
  units for the "!", 2 for a "1", 3 for a "2", "3" or "7", 4 for a "4" to "6"
  (SMALL's widths, the note's script). The exe's horizontal units are the
  remake's. `markShift` in `three/projectileMarks.ts`;
  `unit/projectileMark.spec.ts`.
- `[exe]` **It is drawn after everything but the effects' squares near the eye**: every
  text goes in sort bucket 1, whatever its depth, and the flush walks the buckets far to
  near (dll 0x10008F5F..0x10008F87, 0x10003BEF..0x10003C24, the same note § The order).
  `MARK_ORDER` in `three/addedOrder.ts`; `e2e/002/doused-mark.spec.ts`.
- `[exe]` **A flake in front of it leaves a hole in it, its own shape.** A flake goes down
  first and writes its depth, 1389 for the nearest layer and up to 11,111
  ([../sky.md](../sky.md)), so a mark farther off than that shows the flake on the
  ground behind there and not white. One nearer than 1389 is whole in any snow.
  `three/weather.ts`; `e2e/002/weather-paint.spec.ts`.
- `[exe]` **A puff or a splash hides it only from afar.** A square under 808 from the
  eye is in bucket 0 and comes after the mark: nearer than the mark it adds its light
  to it, farther it is hidden by it. One farther off has written its depth already,
  and hides a mark behind it (dll 0x1000919B..0x100091A7, the same note § What is
  drawn after it; [../effects.md](../effects.md)). `squareOrder` in
  `three/addedOrder.ts`; `unit/librarySquare.spec.ts`, `e2e/002/doused-mark.spec.ts`.
- `[exe]` **What stands in front hides it.** The mark is a flat quad at its
  anchor's depth, tested against the depth of the scene, so a wall or a pig
  between the camera and the anchor covers it pixel by pixel, and an anchor
  behind the camera draws nothing (dll 0x1000DDF2, the same note § The order).
  `e2e/002/projectile-mark.spec.ts` covers it with the pig that laid a charge.
- `[exe]` **A doused projectile keeps its mark as it stood, and it sinks with
  it.** The sink is the update's first arm and returns before the timer and the
  state switch (0x435F8E..0x435FF0), and the text test reads the state alone
  (0x45E281..0x45E290). So a lob doused in state 1 prints the figure of the
  picture before the splash — fuse 153 at timer 60 is a 4 — and a MINE SHELL's
  mine doused in state 3 its "!", never a number. One doused in state 0 has
  nothing: a grenade in its first three frames, a mine whose first touch is
  water by its 25th frame, which never clicks either. The douse's own picture is
  the first of 24 with the mark, going down 32 a frame, full white; the 25th
  step makes it state 6 and has none, the 26th deletes it (0x435FF0, 0x43614C).
  `weapons/fire/water-douse.md` § While it sinks,
  `weapons/mine-shell-child-doused.md`. `LobSink` in `lib/game/grenade.ts`,
  `lobMark`; `unit/dousedMark.spec.ts`.
- `[exe]` **Under open water it shows until the water's layer covers it**, white
  and untinted: no ground is drawn there, and what hides it is the grid
  ([../water.md](../water.md)), which its anchor passes on step 15 of the sink
  for a mine and 16 for a grenade where the water lies 320 over the grid, 13 and
  14 at 256, 17 and 18 at 384, and never in CAMP's raised channel. Over a step
  or two near that it is cut, part shown and part covered. It comes of the depth
  the grid writes; nothing is counted. `unit/dousedMark.spec.ts`,
  `e2e/002/doused-mark.spec.ts`.
- `[exe]` **A mine refused its tile as it falls has a countdown in place of its
  "!"** (0x43759D), and the water stops that too
  ([laid-charge.md](laid-charge.md)). `lib/game/fallingMine.ts`;
  `unit/fallingMine.spec.ts`.
