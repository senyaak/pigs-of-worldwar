# A gun's round past its life

How long a round flies straight, and what becomes of it then. The flight is
`lib/game/roundFlight.ts`; what a round meets is `lib/game/bullets.ts`'s.

- `[exe]` **A round's life does not end it.** It flies dead straight, with no
  gravity, for its life in frames, then curves over and falls like a thrown
  thing, 10 a frame squared with no drag, keeping its speed along the ground,
  until the ground, a body, water or the map's edge ends it with that contact's
  own result (`weapons/fire/past-its-life.md`, 0x4368F5..0x436917). A pig it
  comes down on takes the row's whole hit (0x478835). Gravity comes on with the
  frame that takes the age PAST the life and is first added at the end of the
  next one.
- `[exe]` **The life by gun** (the switch at 0x4320D5): 15 frames for 12
  SHOTGUN and 13 SUPER SHOTGUN; 20 for 6 PISTOL, the SUPER GRENADE's fan (the
  pistol's kind) and both flames, 14 and the pillbox's 46; 25 for 9 MACHINE GUN
  and 10 HEAVY M-GUN; 30 for 7 RIFLE, 8 RIFLE BURST and the darts 17 and 18; 90
  for 11 SNIPER RIFLE; 1000 for 15 ROCKET, which never lives that long.
- `[exe]` **The two flames go out at their life** and never fall: on the frame
  that takes one past 20 it is over (0x436925), with sound 14, `FT_GRASS`, at
  100/100 where it is and no effect (0x434E1E).
- `[exe]` **A flame makes that same end on whatever it meets**: the ground
  (0x437F31), a wall or a pig (0x43847B), a laid mine or a fire-rain droplet
  (0x43845C) and the map's edge (0x436110). Neither contact handler plays
  anything for the two kinds (0x4381C4, 0x43856C). In a pig the pig's own
  `I_BULIT1` is heard beside it (0x478939). Water is the exception: the douse is
  quiet of it (0x4328C1). Built as `flameOut`.
- `[exe]` **The knock is along the line the round was sent on**, not the way it
  is falling: the constructor's pitch and bearing, which nothing writes again
  (0x478AA1; 0x432382, 0x432388). Built as `Shot.line`.
- `[exe]` **The map's edge**: x or z past ±15871 ends a round, put back on the x
  and z it had a frame before (0x436044..0x43614C). It is told as `'air'` and
  plays nothing.
- `[exe]` **The top of the world**: a height over 31766, in the exe's doubled
  heights, is put back at 31766 (0x435F6A), so a bullet shot at the sky is held
  there until it falls; the 15 ROCKET is over there (0x435F85).
- `[gap]` **45 HEAVY M-GUN's round has a life of a thousand frames**, not the
  exe's 80 (0x432112): senyaak/pigs-of-worldwar#1201.
- `[gap]` **A round that falls back on the pig that fired it** passes through:
  senyaak/pigs-of-worldwar#739.

A dart's flight has the same life and the same fall, and skims water on the way
(`lib/game/dart.ts`). The computer's test flight always fell past the life
([../computer-aim.md](../computer-aim.md)).
