# The generated level

A map whose name starts `GEN` is not read from its files: the exe makes its
ground at load, from the set's `.GEN` text and a level code (MULTI-PLAYER →
SELECT LEVEL → GENERATE). The reading is in the disasm repo:
`terrain/gen-ground.md` (the steps, the heights, the flood, the random),
`terrain/gen-file.md` (the `.GEN` and the work buffer), `terrain/gen-codes.md`
(the terrain codes, the fitting, the interior), `objects/hull-water-reach.md`
§ The generated level makes its own ground (the tile pass, the large sites),
`objects/gen-objects.md` (the objects, pigs, crates and mines) and
`frontend/level-code.md` (the code), `frontend/custom-generated-level.md`
(CUSTOM LEVEL OPTIONS and the launch). `lib/game/generated/`; specs
`unit/generatedGround.spec.ts`, `unit/generatedObjects.spec.ts` and
`unit/generateLevel.spec.ts`, `e2e/001/generate-level.spec.ts`.

What is built is a pure engine module: from a code to the PMG buffer the exe
would hold, its mines included, and the object list it loads; then, on the
loaded map, where the pigs drop and the crates stand. GENERATE's screens
([menu.md](menu.md)) launch it: the main process's worker makes the ground and
the objects (`main/generatedLevel.ts`) and the battle opens on them with every
side dropped and the crates about (`fielding.ts`).

## The code

- `[exe]` **A code names a ground set, its parameters and a seed.** The
  launch hashes the code's bytes 4..10 (each character ASCII − 0x1F) from its
  length, or from 0 under four characters, draws the set, height, water,
  hills, mines and large objects from it (0x41A710), and hashes it again from
  3 for the generator's stream (0x41A507). So only the last seven characters
  and the length count, and every code of one to three characters is one
  level. `frontend/level-code.md` § From a code. `levelFromCode`.
- `[exe]` **The generator draws from the C runtime's `rand`** (0x4AE3E0), not
  from the battle's stream. `crtRand.ts`.
- `[exe]` **RANDOM's code is fresh each time**: `srand` of the front end's
  frame count `[0x51178C]` (0 at start, +1 every frontend frame,
  0x42749A..0x4274A1), the first draw kept as the next seed, 49 draws thrown
  away, then eleven letters `rand % 26` from A (0x41A650..0x41A69C). So the
  code depends on how long the front end has run and on the codes made before.
  `frontend/level-code.md` § A fresh code. `freshCode`, `frontendRandom.ts`;
  the frames are counted in `ui/frontendFrames.ts` while a front-end record is
  up.
- `[exe]` **A custom level's parameters are CUSTOM LEVEL OPTIONS' rows**
  through 0x41A7D0's tables (water `{10, 5, 0}`, height `{3, 6, 10}`, mines
  `{0, 5, 10}`, large `{0, 4, 10}`), THEME the set, MIRRORED and SKY as they
  stand, PICK-UPS the crates, and the hills `T / 2` drawn from wherever the
  runtime's stream stands; then a fresh code is made (0x41A89E) and hashed
  from the 26 that routine leaves in `ecx`, not from 3 (0x41A685, 0x41A507).
  So the same rows give a new ground every launch. A code level keeps the
  PICK-UPS row as it stands. `frontend/custom-generated-level.md` § The
  launch. `customLevel.ts`, `launch.ts`.
- `[exe]` **After a level from a code the THEME row is the code's set**, on one
  machine and in a network game: the row's state is the ground set itself
  (`[0x520748]`), and the launch writes the code's over it (0x41A756), as
  GENERATE ANOTHER does (0x450BD7). No other row is written, and BACK before the
  launch leaves THEME as it stood. `GeneratedLevel.states` in `launch.ts`, set by
  `startSkirmish` in `main.ts`; `unit/generateLevel.spec.ts`,
  `unit/networkStart.spec.ts`, `e2e/001/generate-level.spec.ts`.
- `[exe]` **In a network game every machine makes the level from the host's
  start** (0x42EB42..0x42EBAC, 0x42EBF6..0x42EC08): a code's from the code; a
  custom one from the host's rows, its hills the first two draws after the
  start's seed when nothing draws between (`terrain/gen-ground.md` § The
  generator and its seed), with no fresh code (0x41A878..0x41A89C) but the one
  the host's CUSTOM LEVEL OPTIONS made as it was entered (0x42D2DC), hashed from
  the large objects' parameter, 0, 4 or 10 (0x41A86A). The siting and the drop
  read FIELD CONDITIONS' PIGS too, which each machine still takes from its own
  rows (senyaak/pigs-of-worldwar#1441).
  `launchFromStart` in `launch.ts`; `unit/networkStart.spec.ts` builds the level
  on two machines, `e2e/001/network-battle.spec.ts` in the app.
- `[gap]` **In the exe a custom level's hills are not always the same on every
  machine; here they always are**, until senyaak/pigs-of-worldwar#1786 is built.
  There the pig of a PLAYER screen that is still leaving can draw from the
  shared random after the start's seed, and that machine's hills can come out
  different (`terrain/gen-ground.md` § The generator and its seed;
  [exe-fixes.md](exe-fixes.md)). `launchFromStart` makes the hills from the
  seed itself, and no screen draws from it.
- `[exe]` **The map is the set's**: id `0x35 + set`, GENSNOW, GENDESRT,
  GENBRACK, GENMUD, GENCHALK, GENLAVA (0x41A4F3..0x41A4FD).
  `GROUND_SET_MAPS`.

## The sky

- `[exe]` **The SKY row picks a mission record, and the mood and the colours are
  both that record's**: the launch copies the first one whose mood is
  `{6, 8, 2, 5}[sky]` (0x41A4E0..0x41A54E), whatever the ground set. SUNNY is
  ROAD's, SUNSET SNIPER's, NIGHT BAY's, GLOOMY TRENCH's. Off its mood come the
  sky, the fog, the rain under GLOOMY, the cold stand at NIGHT and under GLOOMY
  (0x496850; `[game+0x328]`, which SNOWY ground sets and the first pass writes
  over, `frontend/level-code.md` § The parameters) and the unfilled hoof puff at
  NIGHT ([sky.md](sky.md), [effects.md](effects.md)); off the rest of it the
  colours of the models, the ground and the pigs
  ([mission-colours.md](mission-colours.md)). A level from a code never draws
  GLOOMY. `missionOf` in `lib/game/generated/mission.ts`;
  `unit/generatedMood.spec.ts`, `unit/generatedLevelJob.spec.ts`,
  `e2e/002/generated-night.spec.ts`.
- `[exe]` **The night's sound bank sounds the same**: the exe takes
  `sfxnight.srl` for the night moods and sunset (0x485577..0x48558B), and that
  file is byte for byte `sfxday.srl` (`anim/unbanked-sounds.md`), which every
  battle here plays.

## The ground

- `[exe]` **The `.GEN` is read the way the exe searches it**: `JOINS` for each
  `+n` found past `TEXTURES`, `TEXTINFO` below that count, `TOTAL` at the
  keyword + 5, `INTERIOR` entry by entry, `snow` anywhere.
  `terrain/gen-file.md` § The parse. `parseGen`.
- `[exe]` **The heights**: boxes of 5×5 vertices 81 high and of one vertex 3
  high at random columns and rows, stretched to 1000..`4000 + 600·height`,
  smoothed three times with the map's first row and column held at 1000.
  `terrain/gen-ground.md` § The heights, 0x453620, 0x452050, 0x452210.
  `heights.ts`.
- `[exe]` **The flood**, when `TOTAL` is over 24 (all six sets): one level
  fitted so that `water·2401/13` of the 49×49 middle tiles lie under it, the
  ground under it raised to it, its tiles code 0xB, the shore fitted with the
  flood's edge pieces and the dry tiles touching it given `JOINS[2]`.
  `water/drawing.md`, 0x451C10, 0x451B20. `flood.ts`.
- `[exe]` **The dry bands**: the high ground is every empty tile whose vertex
  is over `max − (max − min)/12` — a twelfth (`terrain/gen-codes.md` § The
  order of the code passes, 0x451E97..0x451E99); then blocking in and
  joining. 0x451E4E..0x451F3B. `bands.ts`, `fit.ts`.
- `[exe]` **The interior**: seeds of a further terrain on one kind of tile,
  grown and edged as the `.GEN` says. 0x4518B0. The growth tests no bound, so
  the code grid is one buffer with the heights' copy before it and the turn
  grid after it, as the exe lays them (`work.ts`). `interior.ts`.
- `[exe]` **The large sites**: up to `[0x520768]` sites, two fewer for each
  pig over eight on the field, each drawn up to 201 times (a site passing on the 201st dropped, a defect
  built as the exe has it, [exe-fixes.md](exe-fixes.md)) and kept off water,
  steep ground and earlier sites, its ground levelled to a 7×7 flat with the
  ground round it eased in. 0x452CC0, 0x452980, 0x452410. `sites.ts`.
- `[exe]` **The tiles**: a code's type is `TEXTINFO[c / 10 + 1]` (code 0
  `TEXTINFO[0]`), one lower for a multiple of ten over water or lava; the
  water bit for type 4 off a multiple of ten, or type 0xB; the texture
  `4·slot + rand % 4`; the turn's low three bits as the tile's rotate-and-flip
  byte. 0x454350, 0x454300, 0x454240. `tileType.ts`, `pmgOut.ts`.
- `[exe]` **The mines**: each field drawn is laid in turn on a 64×64 grid —
  a disc of radius r/2, a ring of radius r with four gaps of 16 points, or a
  line right across the map with four gaps of four tiles — a gap clearing
  whatever is under it, an earlier field's mines too, and a point off the grid
  dropped. The shapes are sines and cosines scaled by 4096 and cut, on the
  exe's turn of 6.2831854, a hair over 2π: at a quarter turn the sine cuts to
  4095, so a ring reaches r − 1 to the sides against r along the row, and a
  disc h − 1. The tile pass gives a marked tile that is not wet the mine bit
  and the texture `MINE_TEXTURES` + its drawn texture over four; no generated
  mine is ever on a wet tile, and none is an anti-personnel mine.
  `objects/gen-objects.md` § The mines, 0x4531F0, 0x452EF0, 0x454442..0x454475.
  `mineFields.ts`, `mineTiles.ts`, `pmgOut.ts`.
- `[exe]` **The PMG is never read**: the heights and tiles are written into
  a PMG-shaped buffer (0x4541A0, 0x454350) and the remake hands it to the same
  reader as a file's, `parsePmg`. `ground.ts`.
- `[measured]` **One code, one ground, the exe's**: for one code of each set,
  the level, the heights, the codes by kind, the large sites, the water-bit
  tiles, the mined tiles, the textures' sum, the turns and the random after
  the tile pass are what `terrain/gen-level.py` prints from the exe run in
  `tools/xemu.py`.

## The objects

- `[exe]` **One copied template record per large site, nothing else.** In
  the order the sites were found, each is named from the `.GEN`'s `LARGE`
  list, `rand % N + 1` — TANK, AM_TANK, PILLBOX or BIG_GUN on every set, each
  as likely — and the template POG's first record of that name (its last, if
  none) is copied whole; x = (col − 32)·512, z = (32 − row)·512, y the site
  vertex's height plus 32 × field 9, and the yaw `rand & 0xFFF`. Every other
  field is the template's: on GENMUD the four carry 25 health, elsewhere 255.
  A site the siting did not find gets no object. The `SMALL` list is never
  read, so a generated level has no bushes, trees or other props.
  `objects/gen-objects.md` § The object list, § Props; 0x454150, 0x452D30.
  `largeObjects.ts`.
- `[measured]` For one code of GENSNOW and one of GENMUD, the records' names,
  x, y, z, yaws and health and the random after them are what
  `terrain/gen-level.py` prints.

## The pigs

- `[exe]` **The drop's stream**: on one machine the clock's, reseeded before
  the drop; in a network game the generator's, going on. So the same code
  gives the same ground, objects and mines but other pig spots and crates
  each time. 0x45398A..0x4539A2. `dropStream`.
- `[exe]` **Busy tiles**: water, lava, a wall or a mine with the 3×3 round
  it; a tile whose corners differ by more than 700; ten tiles on every side; the 2×2 of tiles meeting at each large
  object. `objects/gen-objects.md` § The pigs, 0x4539DA..0x453CBF.
  `busyGrid` in `pigDrop.ts`.
- `[exe]` **Each pig**, in the list's order: a free tile at column, then row,
  `rand % 44 + 10`, drawn up to 1001 times, then stepped on a tile at a time
  (column first, wrapping into the next row), 4095 steps at most; its centre,
  the body at the ground + 160; a turn of `rand % 4095`; its tile then busy.
  The spawn point its side keeps is x, that height, z and the turn.
  0x453D2C..0x453F64. `dropPigs`.
- `[exe]` **A mirrored level** (CUSTOM's MIRRORED row): from the second team
  on, the k-th pig of each team takes the k-th of the list's, its tile turned
  over — the row for two teams; for more, the column for the second team, the
  row for the third, both for the fourth — and is not tested against the busy
  grid (a defect, [exe-fixes.md](exe-fixes.md)). 0x453CF0..0x453E66.
- **The level load puts them there** (`fieldGenerated`): every side that was
  set up, `pigsPerSide` pigs each, side after side (0x4A68D0), each at its
  tile's centre and its side's spawn point there. On one machine the drop
  draws from the clock's stream (`dropStream`, 0x45398A..0x4539A2).
- `[exe]` **Every pig of every side opens facing the map's +x**, mirrored or
  not, on one machine and in a network game. It is made with yaw 0 (0x4A6946)
  and put under its canopy (0x47173D); the turn is drawn for it all the same
  (0x453EDA..0x453EE5), and turning a pig under a canopy does nothing
  (0x46AF38..0x46AF41; `parachute/generated-drop.md` § The facing). A defect, in
  [exe-fixes.md](exe-fixes.md). `fieldGenerated`;
  `unit/generatedLanding.spec.ts`.
- `[exe]` **The battle's first step lands them where they stand**, on a rare
  slope the third: they hang at their standing height (0x453ECE..0x453ED7), so no
  canopy is drawn. On dry ground (0x477186, 0x4717D0) each raises the landing's
  dust, `I_PICKUP` at 40, pitch 150, and a footstep at 60, loses no health, and
  gets up once, 11 steps that a move cuts (0x46EDA2..0x46EE04). `DropLift.Placed`
  in `lib/game/parachute.ts`, `lib/game/dropIn.ts`, `dropLanded` in
  `lib/game/engine.ts`; `unit/generatedLanding.spec.ts`.
- `[gap]` **The canopy of a pig the first step does not land** is not drawn here;
  the exe can show it for up to two pictures, on a rare slope
  (`parachute/generated-drop.md` § The landing).
- `[exe]` **In a network game START OF GAME waits for it**: the camera goes on
  the pig whose turn it will be (0x48FCFF, 0x4969A4), and the first turn's card
  is held until nothing has moved for five steps in a row and the sergeant is
  silent, about a quarter of a second (0x490C35..0x490C83). The get-up is not
  waited for. `lib/game/battle/openingWait.ts`; `unit/generatedLanding.spec.ts`.
- `[gap]` **The camera's glide to that pig's front for the wait** (0x4969CD) is not
  built: here it stands behind the pig from the first picture on
  (`canopyDrawn` in `lib/game/dropIn.ts`; `unit/generatedOpeningCamera.spec.ts`):
  senyaak/pigs-of-worldwar#1206.
- `[exe]` **In a death match a dead pig comes back at one of its side's drop
  spots**, facing the turn drawn for that spot (0x453F1C..0x453F64,
  0x4676D0..0x4676E0). `stores` of `fieldGenerated`;
  `unit/generatedLanding.spec.ts`; the rest of the comeback is
  [death-match.md](death-match.md)'s.

## The crates

- `[exe]` **PICK-UPS × 5 crates** (SOME, 1, from the defaults when the level
  comes from a code), each at a free tile of the pigs' busy grid drawn column
  then row `rand % 44 + 10`, at its centre, 64 over the sampled ground, from a
  19-row table weighing 30 (`skills/crate-makers.md` § The generated level's
  crates). The grid is not marked, so two crates can share a tile. The busy
  draws are one budget of 1000 for the whole level, and the weighted pick is
  off by one, so 50 JETPACK comes out 4 times in 30 and 58 AIR STRIKE never
  (both defects, [exe-fixes.md](exe-fixes.md)). 0x4532B0. `crates.ts`.
- `[exe]` **The level load makes each a pickup as it stands**: a skill crate
  with the row's skill and amount handed to the constructor unchanged, not
  through the crate byte table a map's records take, unturned, with no canopy
  and no count (0x45359E..0x4535D2). So it is there from the first picture, its
  middle 64 over the ground where half of it is 96: 32 of it stand in the
  ground until something knocks it loose, or in a death match until it comes
  back by canopy. They come after the last pig, off the same stream
  (0x453F8A..0x453F9B), so they move no pig. `crateRecords` in `crates.ts`, `fieldGenerated` in
  `fielding.ts`; `unit/generatedCrates.spec.ts`.
- `[gap]` **In a network game the constructor gives some of these skills another**,
  as it does in every crate (0x464309..0x464341): senyaak/pigs-of-worldwar#1574.

## The pregame card

A generated level opens on a card before its first turn. The reading is
`turns/pregame-card.md`; `lib/game/pregameCard.ts` has the numbers and the pass
of its keys, `lib/game/battle/pregame.ts` runs the battle under it,
`ui/hud/pregameCard.ts` draws it. Specs `unit/pregameCard.spec.ts`,
`e2e/001/pregame-card.spec.ts`; its camera's are `unit/mapFlight.spec.ts`,
`unit/openingGlide.spec.ts`, `unit/openingView.spec.ts` and
`e2e/001/pregame-camera.spec.ts`.

- `[exe]` **Which battles**: a level from a code or from CUSTOM LEVEL OPTIONS,
  on one machine. A listed level and a network battle open on their first turn
  (0x48F351..0x48F370). `opensOnCard`.
- `[exe]` **Silence.** The music stops and nothing replaces it (the empty range
  2..2, 0x496C58); the distant guns and the beds play.
- `[exe]` **The camera flies as the map view's** (0x496C47): the figure-eight
  of [pause.md](pause.md), turning from pig to pig every 126 frames or as it
  passes one, with the scanner small. A pause over the card goes on with the
  same flight.
- `[exe]` **It swings out of the map's middle.** The battle's build leaves the
  camera at (0, 0, 0), level along +x, with a tilt of 172 of 4096 waiting
  (0x485A11, 0x49EB64..0x49EBC2, 0x49FCED). Each step it goes a sixth of the way
  across the ground and a fifth of the way up to the path's point, its look a
  thirteenth of the way to the first pig, and the tilt loses a third (0x4A4D40,
  0x4A0A70, 0x4A0B50). Two steps are made before the first picture (0x49FDC7,
  0x49FEAA): 31% out, 36% up, the look 15% of the way, the tilt 77. From about
  the twentieth on it trails the point by 350 to 1130. `lib/game/mapFlight.ts`,
  its step out of `lib/game/placer.ts`.
- `[exe]` **The card**: a band of half black, x 0, y H − 115, the screen wide
  and 95 high; on it PLAY THIS LEVEL / GENERATE ANOTHER (texts 185 and 186) in
  the battle's small letters, centred, tops at H − 100, the lit item at 255 and
  the other at 128; under them, at H − 60 and grey 200, CODE: (242) and the
  eleven letters, on a level from a code alone (0x45B960..0x45BB0C). PLAY THIS
  LEVEL is lit first (0x48F127). The band lies under the clock and the corner
  map, which keep their full brightness: it is filed last into the clock's
  bucket, whose newest is drawn first (dll 0x100091A9, 0x10009286), and the map
  is drawn after every bucket (dll 0x10004AEE). The words, in a nearer one, lie
  over the band (dll 0x10008F5F). While the pause is up neither band nor words are
  drawn: it is another arm of the same switch (0x45B959, 0x45BEC5).
- `[exe]` **A name plate is cut off at the band's top edge**
  (`turns/pregame-card.md` § What lies over what). The plates are up for the
  whole flight (0x4A0E78..0x4A0E9B). The band is drawn before them at depth 0
  (0x45BAF8; dll 0x1000F3DA) and a plate's lines and arrow are behind it (dll
  0x1000DF00, 0x1000F3EF), so nothing of one shows in the band's 95 lines, not
  even darkened, and the part over the edge shows whole.
  `behindPregameBand` in `ui/hud/pregameCard.ts`; `unit/pregameCard.spec.ts`,
  `e2e/002/plates-under-paint.spec.ts`.
- `[exe]` **The keys** (0x490976..0x490B71): LEFT and RIGHT move the light with
  the pause menu's click, stop at the ends, and do nothing held together; FIRE
  takes the lit item with the same click. They are read
  off the side to act and off the players here who wait, the machine's player
  among them while a computer acts (0x4902DC..0x490325, 0x490429..0x490491);
  LEFT and RIGHT off the second only when the first holds neither (0x490A36).
  PAUSE opens the pause, and CONTINUE is back on the card.
- `[exe]` **A key still down when the card comes up**, off the page before or off
  CONTINUE. The acting side's word opens full (0x48F19C), the waiting players'
  empty (0x48F1A8), and theirs is not gathered under the pause (0x490470):
  - Two players here: FIRE takes the lit item at once, both times; LEFT and
    RIGHT do nothing, the acting word holding them.
  - The computer to act first: off the page before FIRE takes it and RIGHT
    lights GENERATE ANOTHER; off CONTINUE nothing (0x490403..0x49040D).
  - One player, who acts first: nothing counts until pressed anew (0x491851).
  `lib/game/waitingWord.ts`.
- `[exe]` **Under it** the world steps and the canopies come down, FIRE cuts
  none, no turn begins and the turn clock stands.
- `[exe]` **PLAY THIS LEVEL** (0x49695C..0x496C25): the scanner grows back, the
  birds, bees and butterflies come in, and a sting plays
  ([music.md](music.md)). `three/battle/openingView.ts` has the camera:
  - No canopy up: it cuts behind the opening pig (0x4969E8..0x496A07).
  - A pig under its canopy, the opening one before the first of the list: it is
    back at the map's middle, height 0, and glides from there to the front of
    that pig, backing off 25 a step while it hangs, the tilt from 0
    (0x49F7BC..0x49F86F, 0x4969CD, 0x4A4D5E; `parachute/opening-camera.md`).
    `lib/game/openingGlide.ts`.
  - The flight was looking at that very pig: the camera has none, and the picture
    stands still from the map's middle until the first turn begins. A defect,
    listed in [exe-fixes.md](exe-fixes.md).
- `[exe]` The opening's first steps run a second time there (0x496939, 0x496949):
  every side's health is added up again and the acting side's mines are shown
  again. Nothing answers to them here: the mines shown are asked for on every
  picture, under the card too (`mines.revealed`, `three/battle.ts`).
- `[exe]` **GENERATE ANOTHER** ends the battle, the load screen's pig over its
  last frame, and opens a new level on its card: a level from a code takes
  eleven new letters straight off the running random (0x450B60), one from the
  rows the same rows and a fresh code (0x41A7D0). `openAnother` in `main.ts`.
- `[gap]` **START OF GAME asks for no key here**, so with no canopy up the still
  picture lasts one step of 40 ms, as the exe's does with FIRE still held; there it
  otherwise stands until a key: senyaak/pigs-of-worldwar#1816.
- `[exe]` **No canopy is up when the card closes on a generated level**: the
  first steps under it have landed the pigs (§ The pigs), and PLAY THIS LEVEL
  looks for none (0x49694E..0x496956). Only a FIRE already held as the battle
  starts takes the card before that, and then START OF GAME waits as in a network
  game (`parachute/generated-drop.md` § What it holds up).
  `unit/generatedLanding.spec.ts`.
- `[gap]` **A mirrored level** has more ways out of the still picture:
  senyaak/pigs-of-worldwar#1846.

## Not built yet

- `[gap]` **The card a battle with more than one side opens with** (0x45BBA3..
  0x45BC3B) and, in a network battle on a level from a code, its last line
  `CODE:` and the code (0x45BC40..0x45BC5C, `frontend/level-code.md` § In a
  network game): senyaak/pigs-of-worldwar#1788. Only one player's opening card
  is drawn (`ui/titleCard.ts`).
- `[gap]` **The mirrored level's ground** (CUSTOM LEVEL OPTIONS' MIRRORED
  row): the boxes' copies and the mines' second field are not built; a code
  never sets it (#1424). `terrain/gen-ground.md` § The mirrored level. The pigs'
  mirror is built.
- **Open in the reading**: the bytes the generator never writes — each
  vertex's baked light among them — are what the game's heap held
  (`terrain/gen-ground.md` § Reads before writes); here they are 0, as in the
  emulator. So a generated level's ground draws black under the sky, its
  textures on the map in the corner: what the game shows there is not
  measured (senyaak/pigs-disasm#971).
