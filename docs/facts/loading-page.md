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
each level, all of one reading, each the first battle of a newly started app
with a profile of its own. A task is unbroken work: while one runs, its thread
draws nothing and answers nothing. Every number is milliseconds, the median of
the 15 and, in brackets, the least and the most.

- **What awaited a task is counted with it.** The code that goes on after a
  break the page asked for itself (`scheduler.postTask`) runs in the trace after
  the task and beside it. Until #1492 it was in no number: the asking for the
  shaders, 41 to 54 on TRENCH, was not seen.
- **The machine was not idle.** 20 logical processors, shared with the other
  fleet sessions: no other e2e run (the lock), but builds, type-checks and
  unit runs were free to go. All of it together, the measured app included,
  took 18 to 41 % of the machine during the loads of TRENCH and the GENERATE
  level, and 21 to 73 % during CAMP's.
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

**CAMP**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 58.6 (54.6–103.8) | 5.2 (4.9–9.1) | 14.7 (13.4–22.7) |
| the clips | 25.2 (24.0–46.8) | 2.1 (1.9–3.4) | 14.7 (13.4–22.7) |
| the front-end text | 33.5 (24.4–88.9) | 0.1 (0.1–0.3) | 14.7 (13.4–22.7) |
| the battle text | 28.3 (24.7–89.1) | 0.1 (0.0–0.1) | 14.7 (13.4–22.7) |
| the dashboard | 88.6 (81.4–140.7) | 13.3 (11.7–22.3) | 14.7 (13.4–22.7) |
| the fielding | 3.4 (3.3–5.8) | 3.0 (2.9–5.3) | 0.0 (0.0–0.0) |
| the bodies | 11.0 (9.8–14.5) | 2.0 (1.8–3.2) | 3.6 (3.2–5.3) |
| the hats | 0.0 (0.0–0.1) | 0.0 (0.0–0.1) | 0.0 (0.0–0.0) |
| the canopy | 6.4 (5.6–7.2) | 1.4 (1.3–1.7) | 3.0 (2.7–3.7) |
| the faces | 1.7 (1.5–2.3) | 0.2 (0.2–0.6) | 0.7 (0.6–1.2) |
| the sky | 14.6 (13.5–19.2) | 1.5 (1.3–1.9) | 11.7 (10.9–15.9) |
| the weather | 1.0 (0.9–5.4) | 0.2 (0.2–4.3) | 0.2 (0.2–0.4) |
| the mine ground | 0.8 (0.6–2.1) | 0.1 (0.1–1.7) | 0.2 (0.1–0.2) |
| the water | 0.6 (0.5–2.7) | 0.1 (0.0–1.8) | 0.1 (0.1–0.2) |
| the shadows | 2.7 (2.3–4.2) | 0.4 (0.3–0.9) | 1.8 (1.7–3.2) |
| the game | 0.8 (0.7–1.3) | 0.8 (0.7–1.3) | 0.0 (0.0–0.0) |
| the scene | 207.8 (175.1–261.7) | 32.8 (27.9–44.6) | 3.0 (2.8–5.8) |
| the whole load | 336.9 (306.9–452.5) | 32.8 (27.9–44.6) | 14.7 (13.4–22.7) |

**TRENCH**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 58.3 (57.5–61.5) | 5.2 (5.1–5.7) | 15.4 (13.9–17.1) |
| the clips | 24.7 (24.0–25.5) | 2.0 (1.9–2.1) | 15.4 (13.9–17.1) |
| the front-end text | 25.4 (24.3–52.9) | 0.1 (0.1–0.1) | 15.4 (13.9–17.1) |
| the battle text | 25.7 (24.4–54.0) | 0.1 (0.0–0.1) | 15.4 (13.9–17.1) |
| the dashboard | 86.6 (84.3–91.6) | 12.5 (11.8–14.5) | 15.4 (13.9–17.1) |
| the fielding | 3.2 (3.1–3.3) | 2.8 (2.7–2.9) | 0.0 (0.0–0.0) |
| the bodies | 23.8 (22.2–25.4) | 3.1 (2.9–3.6) | 4.1 (3.5–5.4) |
| the hats | 4.7 (4.3–7.7) | 0.4 (0.3–2.6) | 0.4 (0.4–0.5) |
| the canopy | 5.7 (5.4–7.5) | 1.4 (1.1–2.2) | 3.0 (2.9–4.6) |
| the faces | 1.5 (1.4–3.7) | 0.2 (0.1–2.1) | 0.7 (0.6–1.0) |
| the sky | 13.6 (13.1–14.3) | 1.4 (1.3–1.9) | 11.1 (10.8–11.8) |
| the weather | 0.9 (0.9–1.3) | 0.2 (0.2–0.7) | 0.2 (0.2–0.4) |
| the mine ground | 0.7 (0.6–3.0) | 0.1 (0.1–2.2) | 0.1 (0.1–0.2) |
| the water | 0.5 (0.5–1.4) | 0.0 (0.0–1.2) | 0.1 (0.1–0.1) |
| the shadows | 2.7 (2.5–4.1) | 0.4 (0.3–0.6) | 1.9 (1.8–3.3) |
| the game | 1.2 (1.2–1.5) | 1.2 (1.2–1.5) | 0.0 (0.0–0.0) |
| the scene | 202.1 (187.5–219.1) | 44.1 (41.0–50.2) | 2.8 (2.6–4.7) |
| the whole load | 352.0 (332.9–363.6) | 44.1 (41.0–50.2) | 15.4 (13.9–17.1) |

**A GENERATE level**

| stage | length | renderer held | main held |
| - | - | - | - |
| the ground | 98.8 (96.3–103.7) | 13.0 (12.7–13.7) | 10.1 (9.6–14.6) |
| the clips | 24.6 (23.6–25.2) | 2.1 (1.9–2.8) | 10.1 (9.6–14.6) |
| the front-end text | 25.3 (23.9–26.7) | 0.1 (0.1–0.2) | 10.1 (9.6–14.6) |
| the battle text | 25.1 (24.1–25.9) | 0.0 (0.0–0.1) | 10.1 (9.6–14.6) |
| the dashboard | 57.7 (54.5–61.3) | 3.3 (3.1–4.8) | 10.1 (9.6–14.6) |
| the fielding | 9.5 (8.9–10.1) | 8.7 (8.4–9.5) | 0.0 (0.0–0.0) |
| the bodies | 32.0 (30.9–39.5) | 3.6 (3.3–4.0) | 7.0 (6.7–13.9) |
| the hats | 7.3 (6.6–8.1) | 1.8 (1.3–2.2) | 0.5 (0.4–1.0) |
| the canopy | 6.2 (5.7–6.6) | 1.1 (1.0–1.1) | 3.5 (3.2–4.2) |
| the faces | 1.5 (1.4–1.7) | 0.1 (0.1–0.2) | 0.7 (0.6–0.8) |
| the sky | 14.2 (14.0–14.7) | 1.3 (1.2–1.4) | 11.9 (11.6–12.1) |
| the weather | 0.1 (0.1–0.1) | 0.1 (0.1–0.1) | 0.0 (0.0–0.0) |
| the mine ground | 1.1 (0.9–1.3) | 0.2 (0.1–0.6) | 0.3 (0.2–0.6) |
| the water | 0.6 (0.5–0.7) | 0.0 (0.0–0.1) | 0.1 (0.1–0.1) |
| the shadows | 2.6 (2.4–2.9) | 0.4 (0.3–0.7) | 1.8 (1.7–2.0) |
| the game | 1.1 (1.1–1.2) | 1.1 (1.1–1.2) | 0.0 (0.0–0.0) |
| the scene | 170.9 (157.6–187.7) | 24.2 (22.4–27.7) | 2.9 (2.6–3.5) |
| the whole load | 349.4 (332.5–363.5) | 24.2 (22.4–27.7) | 12.0 (11.6–14.6) |

A block does not stop at a stage's end. The longest whole ones, and how much of
each the thread was working rather than waiting:

| block | CAMP | TRENCH | GENERATE |
| - | - | - | - |
| the renderer, longest | 32.8 (27.9–44.6), working 31.0 | 44.1 (41.0–50.2), working 42.0 | 24.2 (22.4–27.7), working 23.4 |
| the renderer, second | 24.6 (22.9–35.1), working 10.0 | 23.4 (22.5–26.6), working 9.2 | 22.4 (20.8–23.3), working 9.2 |
| the renderer, third | 15.6 (11.7–22.3), working 15.3 | 13.8 (11.9–17.2), working 13.1 | 13.5 (13.1–14.2), working 13.2 |
| main, longest | 14.7 (13.4–22.7), working 14.4 | 15.4 (13.9–17.1), working 15.1 | 12.0 (11.6–14.6), working 11.9 |
| after the load, longest | 38.3 (35.9–58.0), working 36.0 | 53.3 (51.6–57.8), working 51.6 | 43.9 (40.7–53.9), working 42.0 |

**The scene is built in pieces, and the page may draw between two of them**
(`ui/battle/open.ts`, `three/battle.ts`; `pieces/letGo.ts` is the break). In
their order, over 44 of the 45 loads (in one of TRENCH's a task of the
browser's own fell among them):

| piece | CAMP | TRENCH | GENERATE |
| - | - | - | - |
| the last battle put away, the renderer and its context | 24.6 (22.9–35.1) | 23.4 (22.5–24.0) | 22.6 (22.4–23.3) |
| the sound, the sky, the fog and the weather | 6.1 (4.7–9.5) | 4.9 (4.6–6.6) | 3.7 (3.6–3.9) |
| the ground's arrays | 13.5 (8.5–17.2) | 11.5 (9.9–16.6) | 8.2 (8.0–9.1) |
| the ground's art | 3.6 (2.6–4.2) | 3.7 (3.0–4.6) | 2.0 (2.0–2.3) |
| the water and the props | 11.0 (8.8–16.7) | 8.7 (8.2–13.9) | 6.6 (6.3–7.0) |
| the squads | 4.5 (3.8–13.8) | 9.1 (8.8–17.2) | 8.8 (8.4–9.6) |
| the engine | 15.0 (10.2–17.1) | 12.5 (11.5–13.8) | 7.9 (7.7–8.0) |
| what shows the engine | 5.2 (4.7–7.9) | 5.4 (5.0–6.3) | 5.2 (5.1–6.0) |
| the shaders asked for | 32.8 (27.9–44.6) | 44.7 (41.8–50.2) | 24.2 (20.8–27.7) |

What the blocks are, by the same spec with a CPU profile in the trace
(`POW_LOAD_PROFILE=1`):

- **Two pieces are over a frame, and only WebGL can do either**: the asking for
  the shaders, which is three's own walk over the scene (`renderer.compile`,
  `three/shaders.ts`), and the making of the renderer, most of it the context's.
  Everything else of the scene, arithmetic or not, is under a frame at the
  median, the engine's 15.0 on CAMP the nearest to one, so none of it is in a
  worker. As one piece, before #1492, the scene held the renderer 93 (75–111) on
  CAMP, 95 (81–101) on TRENCH and 71 (69–116) on the GENERATE level, over 10
  loads of each, the machine 19 to 74 % busy.
- **The renderer's third is work**: a piece of what is read together, by the
  profile most of it the browser's own and in no script of the game's, or on a
  map one of the pieces above. On a GENERATE level it is the ground's answer taken in, about
  13. The fielding after it, 9, is a piece of its own; the two were one of 23.
- **A battle put away between two pieces leaves nothing behind**, whoever puts it
  away: LEAVE, another battle opened over it, or a piece that fails. What is made
  is listed with its undoing as it is made (`pieces/made.ts`,
  `ui/battle/load.ts`), and the load refuses at its next piece. No frame of the
  battle is stepped or drawn before its last stage is over. Specs
  `unit/battleInPieces.spec.ts`, `unit/loadInPieces.spec.ts`,
  `e2e/002/battle-in-pieces.spec.ts`.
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
  nation's and does not grow with the nations on the field. It held main 14 at
  the most over the 45 loads, so it stays in the main process. Decoded once for
  each of a class's three models, as it was, it held main 38 on TRENCH and 61 on
  a GENERATE level.
- **The scene's stage ends with its shaders compiled**: past its last piece it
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
60, the slowest median and a third more, over the least held of three loads. On a
GENERATE level it holds main's longest block of the first five stages to a frame,
16.7, over the least held of the three.

The first frame has a ceiling of its own, 90: its least of three went up to 70 on
a machine a third busy and its least of six was 46 to 64 with 58 to 84 % of it
busy, and with the shaders of two looks left to it it never held under 97.
