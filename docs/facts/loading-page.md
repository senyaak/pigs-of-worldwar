# The loading page

The page a battle's level loads under: the original's briefing page, 0x45C3D0
(`pigmap/notes.md` § The briefing page, `pigmap/loading-page.md`). Which
page, whether it holds and the bar's geometry are `lib/game/loadPage.ts`; the
drawing is `ui/briefing.ts`; the specs `unit/loadPage.spec.ts` and
`e2e/001/multiplayer-load-page.spec.ts`.

## Which page

- `[exe]` **A battle of one side — the campaign — loads under its mission's
  page**, `briefing\level<position>.bmp` (mode 2; the training ground's
  `level0.bmp` is mode 5), position 1 with the enemy's portrait pasted in at
  (342, 190) (`pigmap/notes.md` § The briefing page).
- `[exe]` **A battle of more than one side loads under `loadmult.bmp`**, the
  picture loose in `Language/Tims` (mode 1, the name at 0x4CFB18, 0x45CBED).
  The battle runner asks only the side count: any count but one is mode 1,
  at the first battle after the front end (0x47E095 → 0x47E0EE) and at every
  one after (0x47E905 → 0x47E981). So MULTI-PLAYER's listed levels,
  GENERATE's levels and the network's battles all load under it; CHEAT LEVEL
  SELECT launches the campaign's position, one side, and does not
  (`pigmap/loading-page.md`).

## The bar

- `[exe]` **The bar fills while the level loads**, drawn over either page the
  same way (0x45C5DD..0x45C65C for mode 2, 0x45CD5C..0x45CDD5 for mode 1): the
  load's step (0..17) times the float 1/17 times 328, truncated, is how wide
  it is; it takes the top 15 rows of `briefing\loadbar.bmp`, that wide, onto
  (152, 451), 16 high.
- `[exe]` **The bar steps once per stage of the load, 17 in all, and on
  nothing else**: each of the level load's progress stages calls 0x45CF90,
  which counts the step up, caps it at 17 (0x45CFA4, 0x45CFB0..0x45CFBD) and
  draws the page again (`pigmap/loading-page.md`). There is no clock: a slow
  load is a slow bar. Ours reports its own 17 stages — which of our loads
  makes each one is ours, the count is the exe's — through the `stage` the
  page hands the load (`ui/battle/open.ts`, `ui/briefing.ts`,
  `lib/game/loadPage.ts` `stepLoad`).

## When the load is in

- `[exe]` **One side: the page holds for a key**, and a key starts the
  mission (0x45D2E0, 0x480870; `pigmap/notes.md` § The pre-mission chain,
  step 6).
- `[exe]` **The hold draws no bar.** Every frame of it blits the page alone
  over the whole screen (0x45D46C..0x45D488). It builds a 330-wide bar's
  rectangles (`[0x4BC910]`, 0x45D3A9..0x45D426) and never draws them.
- `[exe]` **PRESS ANY KEY stands still, centred, two pixels above the bar's
  top**: y = trunc(sy·451) − 2 (0x45D3D9..0x45D3E1, 0x45D469), taken once
  before the hold's loop, so it does not creep; x = W/2, centred
  (0x45D497..0x45D4A3, through 0x481C20). At 640×480 that is y 449
  (`lib/game/loadPage.ts` `HOLD_TEXT_Y`).
- `[exe]` **More than one side: no hold.** The hold is called only for one
  side (0x47E2BC..0x47E2D2); a MULTI-PLAYER battle is up the moment its load is
  in, and its page takes no key.
- `[deliberate]` A level that will not open goes back to the squad from a
  campaign page and to the main menu from a multi-player one; the original's
  load cannot fail.

## What a load costs

`[measured]` 2026-12-22 by `e2e/002/load-blocks.spec.ts`, which reads both
processes' tasks off Chromium's own trace (`e2e/loadBlocks.ts`): 15 loads of
each level, each the first battle of a newly started app with a profile of its
own. A task is unbroken work: while one runs, its thread draws nothing and
answers nothing. Every number is milliseconds, the median of the 15 and, in
brackets, the least and the most.

- **The machine was not idle.** 20 logical processors, shared with the other
  fleet sessions: no other e2e run (the lock), but builds, type-checks and
  unit runs were free to go. All of it together, the measured app included,
  took 11 to 27 % of the machine during the loads, 44 % at the most, at one of
  CAMP's.
- **The levels.** CAMP; TRENCH, the largest of the campaign's 26 maps by the
  bytes of its five files in `Maps/` (465,154; RUMBLE's 458,914 is the next,
  and every map's `.PMG` is the same size); and the level GENERATE makes of the
  code ABCDEFGHIJK. All three were opened past the menus (`pow.open`,
  `pow.openGenerated`), so the loading page's own drawing is not in it.
- **The first five stages are read together** and land in any order. Each one's
  length is from the load's begin; its renderer block is the task its answer
  landed in, the dashboard's the longest of the rest. The main process answers
  all five in turn, so its longest block is given once for them all. Every
  other stage begins where the one before it ends.
- **Measured again since**, by the same spec, when a nation's skins came to be
  decoded once (#1522): the bodies' rows. 10 loads of each level, the machine 13
  to 28 % busy, 59 % at the most, at one of the GENERATE level's.
- **And again** when the dashboard's art came to be painted off no canvas
  (#1524): the dashboard's length and what it holds of the renderer, on the two
  maps. 5 loads of each level, the machine 25 to 35 % busy.
- **And again on the GENERATE level**, by the same spec, when its making went to
  the worker's thread (#1523): the first five rows' lengths and what they hold
  main, the whole load's length and main's longest block. 15 loads, the machine
  25 to 35 % busy with the other sessions' work.
- **And the GENERATE level once more**, with both of the last two in: its first
  five rows, all of one reading. 5 loads, the machine 43 to 49 % busy. What either
  of the two gave for that level by itself is not in the tables.
- **And again with all of these in**, when the battle came to wait for its shaders
  before it is shown (#1520): on all three levels the scene's row, the whole
  load's row and the four longest blocks under the tables, all of one reading. 15
  loads of each level, the machine 21 to 53 % busy.

**CAMP**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 53.4 (52.0–63.7) | 4.9 (4.6–5.4) | 13.2 (12.2–18.7) |
| the clips | 23.6 (23.0–26.5) | 1.9 (1.8–2.3) | 13.2 (12.2–18.7) |
| the front-end text | 25.6 (23.5–49.6) | 0.1 (0.1–0.8) | 13.2 (12.2–18.7) |
| the battle text | 46.1 (23.9–55.9) | 0.1 (0.0–0.1) | 13.2 (12.2–18.7) |
| the dashboard | 88.8 (85.3–91.8) | 13.4 (12.1–14.2) | 13.2 (12.2–18.7) |
| the fielding | 3.4 (3.1–4.0) | 3.4 (3.1–4.0) | 0.0 (0.0–0.7) |
| the bodies | 10.0 (9.8–10.3) | 1.9 (1.8–1.9) | 3.5 (3.3–3.7) |
| the hats | 0.1 (0.0–0.1) | 0.1 (0.0–0.1) | 0.0 (0.0–0.0) |
| the canopy | 5.7 (5.5–6.6) | 1.3 (1.2–1.4) | 3.0 (2.9–3.5) |
| the faces | 1.5 (1.3–1.9) | 0.2 (0.1–0.9) | 0.8 (0.6–0.8) |
| the sky | 13.7 (13.2–14.8) | 1.3 (1.2–1.7) | 11.3 (10.9–11.8) |
| the weather | 1.0 (0.9–1.2) | 0.2 (0.1–0.6) | 0.2 (0.2–0.3) |
| the mine ground | 0.7 (0.6–2.8) | 0.1 (0.1–2.0) | 0.1 (0.1–0.3) |
| the water | 0.6 (0.5–2.7) | 0.0 (0.0–2.4) | 0.1 (0.1–0.1) |
| the shadows | 2.5 (2.4–2.6) | 0.4 (0.3–0.4) | 1.7 (1.6–1.8) |
| the game | 0.7 (0.7–0.8) | 0.7 (0.7–0.8) | 0.0 (0.0–0.1) |
| the scene | 208.3 (174.4–283.1) | 89.4 (68.7–125.7) | 3.4 (2.7–5.9) |
| the whole load | 342.7 (305.3–469.8) | 90.6 (70.2–127.1) | 14.2 (12.4–22.9) |

**TRENCH**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 57.0 (55.7–106.7) | 5.2 (5.1–5.6) | 14.3 (13.1–15.6) |
| the clips | 23.9 (23.4–26.9) | 2.0 (1.9–2.4) | 14.3 (13.1–15.6) |
| the front-end text | 47.7 (24.1–55.5) | 0.1 (0.1–0.1) | 14.3 (13.1–15.6) |
| the battle text | 25.2 (24.0–56.3) | 0.0 (0.0–0.1) | 14.3 (13.1–15.6) |
| the dashboard | 93.8 (90.5–108.2) | 14.1 (13.1–16.9) | 14.3 (13.1–15.6) |
| the fielding | 3.0 (2.8–4.0) | 3.0 (2.8–4.0) | 0.0 (0.0–0.9) |
| the bodies | 24.6 (22.3–25.9) | 2.9 (2.8–3.1) | 5.0 (3.6–6.0) |
| the hats | 4.3 (4.1–6.6) | 0.6 (0.3–2.6) | 0.4 (0.3–0.5) |
| the canopy | 5.2 (4.9–5.8) | 1.0 (0.9–1.5) | 2.8 (2.6–3.1) |
| the faces | 1.3 (1.3–1.5) | 0.1 (0.1–0.2) | 0.6 (0.6–0.7) |
| the sky | 13.5 (13.1–14.1) | 1.3 (1.2–1.4) | 11.1 (10.8–11.6) |
| the weather | 1.0 (0.9–1.2) | 0.2 (0.2–0.6) | 0.2 (0.2–0.3) |
| the mine ground | 0.7 (0.6–2.6) | 0.1 (0.1–2.0) | 0.1 (0.1–0.1) |
| the water | 0.6 (0.5–0.9) | 0.0 (0.0–0.5) | 0.1 (0.1–0.1) |
| the shadows | 2.5 (2.4–2.8) | 0.3 (0.3–0.6) | 1.7 (1.7–1.8) |
| the game | 1.2 (1.1–1.6) | 1.2 (1.1–1.6) | 0.0 (0.0–0.0) |
| the scene | 207.9 (181.9–252.1) | 93.1 (75.8–97.7) | 2.7 (2.6–4.9) |
| the whole load | 353.6 (332.3–437.4) | 94.8 (77.3–99.3) | 15.3 (14.4–23.2) |

**A GENERATE level**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 123.6 (113.8–127.9) | 15.1 (12.8–17.2) | 14.3 (11.4–15.8) |
| the clips | 29.2 (28.1–31.4) | 2.7 (2.2–3.0) | 14.3 (11.4–15.8) |
| the front-end text | 30.0 (29.5–32.6) | 0.1 (0.1–0.2) | 14.3 (11.4–15.8) |
| the battle text | 30.2 (29.1–32.7) | 0.1 (0.0–0.1) | 14.3 (11.4–15.8) |
| the dashboard | 70.0 (65.1–71.9) | 4.4 (3.2–5.2) | 14.3 (11.4–15.8) |
| the fielding | 8.4 (8.3–8.8) | 8.4 (8.3–8.8) | 0.0 (0.0–0.7) |
| the bodies | 30.2 (29.8–40.7) | 3.4 (3.3–4.4) | 6.6 (6.5–10.3) |
| the hats | 4.5 (4.4–5.0) | 0.3 (0.3–0.5) | 0.3 (0.3–0.4) |
| the canopy | 5.6 (5.5–6.0) | 1.2 (1.2–1.4) | 2.9 (2.7–3.1) |
| the faces | 1.4 (1.3–1.5) | 1.0 (0.1–1.1) | 0.7 (0.6–0.7) |
| the sky | 14.2 (13.6–16.0) | 1.3 (1.2–1.6) | 11.7 (11.4–13.5) |
| the weather | 0.1 (0.1–0.1) | 0.1 (0.1–0.1) | 0.0 (0.0–0.0) |
| the mine ground | 1.1 (1.0–1.4) | 0.1 (0.1–0.5) | 0.3 (0.2–0.7) |
| the water | 0.6 (0.5–0.7) | 0.0 (0.0–0.1) | 0.1 (0.1–0.1) |
| the shadows | 2.5 (2.4–2.7) | 0.4 (0.3–0.6) | 1.7 (1.7–1.8) |
| the game | 1.1 (1.0–1.1) | 1.1 (1.0–1.1) | 0.0 (0.0–0.0) |
| the scene | 197.2 (173.7–240.0) | 71.5 (67.2–95.6) | 3.1 (2.6–5.2) |
| the whole load | 391.3 (351.1–496.2) | 73.0 (68.7–97.4) | 14.1 (11.6–21.7) |

A block does not stop at a stage's end. The longest whole ones, and how much of
each the thread was working rather than waiting:

| block | CAMP | TRENCH | GENERATE |
| - | - | - | - |
| the renderer, longest | 90.6 (70.2–127.1), working 75.6 | 94.8 (77.3–99.3), working 78.9 | 73.0 (68.7–97.4), working 57.6 |
| the renderer, second | 12.8 (11.5–21.2), working 12.2 | 12.8 (11.9–20.8), working 12.4 | 23.0 (21.9–30.3), working 22.6 |
| main, longest | 14.2 (12.4–22.9), working 13.9 | 15.3 (14.4–23.2), working 15.2 | 14.1 (11.6–21.7), working 13.2 |
| after the load, longest | 37.2 (35.4–64.5), working 35.6 | 52.6 (51.0–66.8), working 51.1 | 46.9 (41.5–64.7), working 45.4 |

What they are, by the same spec with a CPU profile in the trace
(`POW_LOAD_PROFILE=1`):

- **The renderer's longest is the scene**: from the shadows' answer to past the
  last stage, one piece of work — the renderer and its WebGL context made
  (`three/scene.ts`), the ground, the engine, the props and the squads built
  (`three/battle.ts`).
- **The renderer's second is work.** On the two maps it is a piece of what is read
  together, under 22 in every load, by the profile most of it the browser's own
  and in no script of the game's. On a GENERATE level it is the ground's answer taken in,
  about 15. The worker's answer is the last of the five to land there, the
  dashboard's art being in long before, so the fielding follows in the same piece
  and makes it 23.
- **No canvas is read back while a battle loads.** The first read of one waits
  for the graphics process, however small it is. The dashboard's art was painted
  through a canvas and held the renderer 46 to 50 for it, 1.5 of it work; the
  colour is multiplied into the picture's own bytes now (`tinted`,
  `ui/sprites.ts`). Three ways of painting it, taken in turn in one run, 5 loads
  each, the machine 29 to 67 % busy, CAMP / TRENCH / GENERATE: read off a canvas
  80 / 81 / 82, off a canvas kept in ordinary memory (`willReadFrequently`)
  14 / 14 / 4, off the bytes 14 / 13 / 4. The last two are the same load, and the
  bytes need no canvas.
- **Main's longest is decoding**: on a map one of the five files read together,
  on a GENERATE level one of those, the sky or the bodies.
- **A GENERATE level is made on the worker's thread** (`main/worker/`,
  `main/generatedLevel.ts`), and main is held under a frame while it is. Made on
  main, it held main 32.3 (29.0–40.6) and what is read beside it waited: the
  clips and the texts landed at 55. The whole load is 336 (322–358) that way and
  320 (299–336) this way, 15 loads of each build in turn, the machine 29 to 47 %
  busy.
- **The bodies' skins hold main under a frame**: each nation's texture archive is
  decoded once, whatever classes it fields, and one nation after another
  (`ui/bodyArts.ts`, `loadModels` in `main/assets.ts`), so a piece is one
  nation's and does not grow with the nations on the field. It held main 10 at
  the most over the 30 loads, so it stays in the main process. Decoded once for
  each of a class's three models, as it was, it held main 38 on TRENCH and 61 on
  a GENERATE level.
- **The scene's stage ends with its shaders compiled**: past its one block it
  waits for the driver, which compiles them all beside the thread
  (`three/shaders.ts`), and no frame of the battle is drawn before that. The
  last step so says that the battle can be shown. The wait adds about 120
  to the load and takes 280 to 330 off the first frame.
- **The first frame is work and not a wait**: every shader it wears is compiled
  by then, those of what is only made in it as well (`three/laterLooks.ts`).
  With them asked for by the frame itself, over 15 loads of each level before
  #1524, it held the renderer 367 on CAMP, 382 on TRENCH and 332 on the GENERATE
  level, 57 to 76 of it working.

`e2e/002/load-blocks.spec.ts` holds the renderer's longest block of a load to
120, the slowest median and a third more, over the least held of three loads.
With 67 to 84 % of the machine busy, half its processors taken on purpose, the
least of three was 93 to 103 and no single load passed 114. On a GENERATE level
it holds main's longest block of the first five stages to a frame, 16.7, over the
least held of the three.

The first frame has a ceiling of its own, 90: its least of three went up to 70 on
a machine a third busy and its least of six was 46 to 64 with 58 to 84 % of it
busy, and with the shaders of two looks left to it it never held under 97.
