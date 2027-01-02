# The menus

- `[exe]` **The front end opens on the TITLE SCREEN, once a launch**
  (`frontend/title-screen.md`, 0x45CFD0, called at 0x427299). After the
  opening films, or ESC through them, the install's 640×480 `title.bmp`
  fills the screen at (0, 0) and the words `PRESS.bmp`, `ANY.bmp` and
  `KEY.bmp` stand on y 443 under it: ANY at x 323, PRESS ending 10 pixels
  before it and KEY starting 10 after it, by the words' own widths
  (0x45D14E..0x45D170) — 251, 323 and 373 on the shipped art; the x the exe
  stores for PRESS and KEY are never read. Each word bobs 5 pixels about its
  line on the sine of the clock, truncated, a turn every 819.2 ms, PRESS,
  ANY and KEY a quarter turn apart, timed by the clock of the pass before
  last (0x45D1CD..0x45D296). Every blit is opaque, the words' white ground
  over the picture's white band (0x44D4D0 with no flags). `COINFLIP`, entry
  23 of the front end's bank, sounds once at full volume as it opens
  (0x45D1C8). A bound control or a counted key leaves it for the main menu,
  with no time limit (0x45D243, 0x45D259); it is shown only as the front end
  opens at launch, and clears its own latch (0x427270..0x427297, 0x45D0E0),
  so the main menu reached again never shows it. `lib/game/titleScreen.ts`,
  `ui/titleScreen.ts`; specs `unit/titleScreen.spec.ts`,
  `e2e/001/title.spec.ts`. The e2e suite's switch that keeps the cold start
  off a launch keeps the title off too (`POW_COLD_START=0`).
- `[play]` **The TITLE SCREEN's pointer**, under the rule below that the
  mouse works every menu: a click anywhere is the any-key. The exe has no
  pointer; this is the remake's.
- `[gap]` **A German install's title places ANY at x 513** and the other two
  words off it (`[g+0x20C]` the language letter `'G'`, 0x45D0CC); the remake
  does not know the install's language letter, the registry's
  `LanguageLetter` (`library/startup-checks.md`), and places the words as on
  any other install.
- `[exe]` **The menu's LAYOUT is the exe's, bar two pieces.** The exe computes
  its screen coordinates in the draw code rather than storing them, and screen
  1's arm has been read blit by blit (`frontend/notes.md`), so `LAYOUT` in
  `ui/barScreen.ts` carries the original's numbers with the address each came
  from: the machine at (25, 0), the title at (261, 112), the column at 284
  stepping 40, the lamps flush to its right at 493, the dial at (105, 192), a
  cog at (9, 192) and `cogb` — 96×208, TWO cogs in one sprite — at (539, 160).
  **The frontend widens itself by a global 50 and does it two ways**: a plate
  repeats a band of its own art once, the machine repeats a two-pixel column
  twenty-five times, so the grille GROWS with the column rather than sitting
  behind it. Getting that wrong is what had our plates over the wrong recesses,
  and the machine 128 pixels too low.

  **A widget's frame is a WALK, and the flip is the exe's own.** The original
  never plays a clip: a widget holds one frame, something asks for another,
  and a per-tick pass steps it there one frame at a time, rebuilding the
  sprite each step (`ui/frames.ts`; decoded as 0x512C18 / 0x423E10 / 0x41FEC0
  / 0x41F110). The plates and the title are ONE widget: built on frame 2,
  asked for frame 6 — which wraps back to the first of six — one frame per
  engine tick, and the request is guarded by the widget not already walking
  AND by the entrance having climbed past -50. So the flip lands as the
  machine finishes driving in. Every number there is read; the remake had put
  the flip at that moment already, from play's word alone, and this replaced
  a 0.3-second timer with the mechanism.

  `[exe]` **The walk, and what waits for it.** A widget asked for a frame shows
  every one between, one a tick, and stops on it (0x41FF5A, 0x41FF74). It is
  busy (0x420030) until the tick after it has arrived, since the landing step
  loads the counter again (0x41FF0C, 0x41FF8C), and a screen's update runs
  before the walk (0x42791C), so it sees an arrival a tick later. A builder
  that clicks does it on the frame asked for and on no other (0x41F1A8 the
  needle, 0x41F36C the reel, 0x41F511 the confirm box's dial, 0x41F55B its
  box). What waits:
  - the confirm box's leave: the words hide, then the dial parks on frame 3,
    three ticks from either answer, and only then do the box turn back and the
    pieces launch (0x425A9F..0x425B43); its band goes on round to frame -3,
    `name5`, `name4`, `name3` (0x425A8D);
  - LOAD ARMY and SAVE ARMY: the screen falls once the panel has rolled shut,
    four ticks (0x426427);
  - VOLUME CONTROL: the panel sinks once both knobs are home, a tick a step of
    the louder (0x426228, 0x426234);
  - CONTROLLER SETUP: the poster slides in from its third frame on (0x42518E)
    and the leave is not over before it has rolled up, six ticks (0x426381).

  Each of those asks is refused while the widget walks, so a leave that starts
  in the middle of an arrival sees the arrival's walk out first.
  `unit/widgetWalk.spec.ts`.

  **The dial's needle points at the lit row**, and that is the exe's: the
  selection handler (0x427C90) aims widget 4 at frames 0, 4, 7 and 11 for the
  four rows, and the widget walks there one frame a tick. Spreading twelve
  frames evenly over the rows gives those four back exactly, which is what
  `needleFrame` does.

  **NOTHING on this screen animates by itself.** Three widgets move and each
  moves because something asked it to: the plates and title turning over, the
  needle, and the lit row's lamp on script 1002 (`light2` 1 tick, `light3`
  10, `light2` 1, `light1` 5, looping). **The cogs are STILL PICTURES** — both
  are built on frame 0 and no call site asks for another. What turns is the
  plates; what is heard is `cog.wav`, one 32 ms tooth a tick, while the screen
  drives in or out.

  **The WORDS have boxes of their own, and the items are CHARS2.** The
  frontend builds two text objects (`frontend/words-and-boxes.md`): CHARS3
  (0x426B16), one atlas, for some titles and CREDITS' rows, and CHARS2/L/D
  (0x426AA6) for everything else, where which of the three shades a line wears
  is the MEAN of the colour it is asked for (over 100 light, under 50 dark). A
  line is centred across a box out of `.data`, and the boxes ride the
  entrance: `MENU_TEXT` in `ui/barScreen.ts` carries screen 1's rows, in
  pixels. **The rows' boxes do NOT carry the plates'
  stagger** — the words stay put and the plate moves under them. And the two
  per-frame numbers the plate widget writes are the words riding the turn: a
  letter is cropped to `100 - |v|` per cent of its height and dropped by what
  it lost, the rows and the title on different tables.

  **A press is never gated and the light WRAPS.** The up and down arms are two
  lines each with no travel to wait out and no click of their own — the click
  a player hears on a move is the needle ARRIVING (`Indu006` at half volume).

  **A screen leaves the way it arrives.** Choosing a bar starts the leave arm,
  not a view swap: the plates turn back the other way (frame 0, walked to 3),
  the machine climbs out of the top under constant acceleration, and only once
  it is gone do the tracks walk out sideways. Same for the arrival, in the
  other order — **the tracks slide in BEFORE the screen falls**, and while
  they are moving the update arm does nothing else at all. `ui/drive.ts`, on
  the three integer routines in `ui/springs.ts`.

  **There is NO carriage on the menu.** The remake ran one — `selcog`, the
  arrow with a cog above and below — up and down the column, and play threw
  it out on sight. The disassembly had said the same first: screen 1 never
  loads `selcog`. Exactly one loader arm does, the one serving screen ids 2,
  3, 4, 11 and 12, which loads `name0..5` beside it — the SELECT TEAM / ENTER
  YOUR NAME family, where it goes when those screens are built. `select.mgl`
  is left out on the same evidence. The lit bar is told apart by its lighter
  letters and by its lamp, which is the original's own way.

  **The TRACKS are read too, and they hang off the screen on purpose**: 64
  wide by 638 tall out of 64×480 art, at x -34 and 681 of a 640-wide screen,
  the right one's WIDTH negated so it is drawn mirrored, and the flush clips
  the rest. Reading them literally had looked wrong; it is not. The same
  reading settles the blitter's convention, which this file used to argue from
  the plate and the lamp abutting: the clipper moves a blit's source rect by
  exactly what it moves the destination, so **x/y is the TOP LEFT corner**.

- `[exe]` **A screen's TITLE lands in its KIND's box, at its kind's own
  origin** (`frontend/title-origin.md`, 0x4285A0, the update's tail
  0x425375..0x4253BC). The four title tables are indexed by the kind, never
  the record, and a table box is 80 wider than its row. The main menu's −25
  is kind 1's alone: SELECT TEAM, MULTI-PLAYER and the confirm box (kinds 2
  and 12) carry a constant −50 that does not ride the screen, the PLAYER
  screen, LOAD GAME, CAREER PATH and CONTROLLER SETUP (kinds 5, 8, 13, 15)
  none, and NAME ENTRY's arm prints in a box of its own, riding only the name
  bar's fall. At rest, `ui/titleBox.ts`: NAME ENTRY (130, 21) 375, the
  machine (298, 132) 181, SELECT TEAM (75, 38) 425, the PLAYER screen's team
  name (201, 30) 250, LOAD GAME (133, 56) 206, the confirm box (136, 45) 300,
  CAREER PATH (209, 339) 237, CONTROLLER SETUP (231, 55) 300. The PLAYER
  screen's title IS the team's name (0x4287CB); its own fetext is never
  printed.
- `[exe]` **A screen's TITLE is in the letters of its KIND**
  (`frontend/name-entry.md` § The printer is CHARS3, 0x427951..0x42795D, the
  table 0x427BD4). Kinds 0, 1, 2, 4 and 5 are titled in **CHARS3**, 30 tall:
  NAME ENTRY and ENTER THE LEVEL CODE; MAIN MENU, ONE PLAYER and OPTIONS;
  SELECT TEAM, MULTI-PLAYER and CHEAT LEVEL SELECT; the team's name on both
  PLAYER screens. Kind 3 and every kind over 5 are titled in CHARS2, 16 tall:
  LOAD GAME and SAVE ARMY, the confirm boxes, CAREER PATH, CONTROLLER SETUP,
  MULTI-PLAYER SELECT LEVEL and the NETWORK screens. No screen of the remake
  is of kind 3, which the PC never shows (`frontend/unentered-records.md`), or
  of kind 4. CHARS3 is one atlas, so the title's colour changes nothing on it.
  The line's top is the box's, never centred down it; across, a letter takes
  its width and 3, a space 8, and the last 3 is not counted (0x431910). On the
  machine the title turns over with its plate on all three records, cut and
  dropped by the 30. The exe breaks a title wider than its box, and none is:
  the widest are CHEAT LEVEL SELECT, 197 of 425, ONE PLAYER, 110 of 181, and a
  name of thirteen Ms, 179 of 250. `ui/titlePrinter.ts`;
  `unit/titlePrinter.spec.ts`, and off the canvas `e2e/001/title-font.spec.ts`.
- `[exe]` **The PLAYER screen's BOARD is written by the title printer**, in
  a box of its own after the team's name (0x4287CB, the box (344, 572) 375
  at 0x4288F4: top 334, centred on 332). Every line's y is where its pen has
  walked, 17 a line and 2 a `/S` of the arm's own strings, an icon 2 above
  its letters: the tokens at 336; a lit pig's name, class, PROMOTE and counts
  at 361, 378, 397 and 418, the counts at 397 when the class has no way out;
  with an action lit, a blank line, NEXT MISSION = at 374 and the mission's
  name at 391 (`frontend/player-screen.md` § The BOARD's words).
  `ui/playerBoard.ts`.
- `[exe]` **LOAD GAME writes every word in the PLAIN shade, and its frame
  lies over its info panel** (`frontend/load-save.md`). Kinds 8 and 9 print
  a slot's label in an arm of their own (0x429664..0x4296C5) that never reads
  the lit flag and sets no colour, so every label wears the items' (70, 70,
  50) (0x427B2D..0x427B49): the lit slot is told apart by its blinking plate
  alone. The title is (100, 100, 60), the generic enter's (0x41B35E..0x41B379),
  plain too. The draw arm queues the plates, the frame and the panel in that
  order (0x41E273..0x41E338) after the words, and the flush lays the queue
  from its last entry down (0x41887F..0x418884): the panel at the bottom, the
  frame over its left edge, the plates over the frame, every word on top.
  `ui/slotScreen.ts`, SAVE ARMY's too ([saves.md](saves.md)).
- `[exe]` **The PLAYER screen's two actions stand at y 337 and 393**, START
  MISSION and SAVE TEAM, fetext 50 and 51, their words 27 under the plates'
  tops (0x41DA4D, `frontend/player-screen.md`). The board tells the next
  mission with either lit (0x428952..0x42895D): the map the position byte
  points at, so BOOT CAMP at position 0 (0x428AD3..0x428AEF). There is no
  third row: the item count is 10, the eight pigs and the two actions, and the
  campaign has no screen between missions and no replay of a finished one
  (`frontend/cheat-mission-select.md`). START MISSION plays the next mission:
  it backs the team up (0x42C106) and goes to the launch, record 22, or to
  PLAY TRAINING MISSION?, record 39, at position 0 (0x42C10E), or to CHEAT
  LEVEL SELECT for a team named NAUGHTY PIGS (0x42C11D). `ui/playerScreen.ts`,
  `ui/playerActions.ts`, `lib/game/startMission.ts`; `unit/startMission.spec.ts`,
  `e2e/001/player.spec.ts`.
- `[exe]` **A screen's ITEMS land in their KIND's boxes, at an origin of their
  own** (`frontend/title-origin.md` § Who writes the origin, the records at
  0x4C1728). The −25 is the main menu's alone here too (0x423EB2): SELECT
  TEAM, MULTI-PLAYER and the confirm box carry −50 (0x424131, 0x42477E), and
  CAREER PATH, CONTROLLER SETUP (0x423E97) and VOLUME CONTROL (0x425048)
  none. At rest, `ui/itemBox.ts`: the machine's rows at x 305, 178 wide;
  SELECT TEAM's at 379, 162 wide; YES at 325 and NO at 393, 56 wide; CAREER
  PATH's one name box (209, 373) 237; CONTROLLER SETUP's labels at 175 and
  keys at 331, 218 wide; VOLUME CONTROL's rows printed from 208.
- `[exe]` **VOLUME CONTROL has no title.** The title printer leaves kind 7 at
  once (0x428B73) and nothing else prints record 20's own string, fetext 74
  (`frontend/volume-control-title.md`): the four rows are the panel's only
  words. `e2e/001/volume.spec.ts`.

- `[play]` **The MOUSE drives every menu screen.** The original is keyboard and pad (it ships
  `nomouse.com`); that is overridden: `ui/mouseRows.ts` is the one
  hit test (un-letterbox the canvas, hit the rows the screen is drawing with,
  walk the light one row a tick so nothing jumps — and a CLICK both SEEDS the
  hover and QUEUES: the light walks to the clicked row and the choice lands
  when it arrives, `clicked()`, because a screen entered under a parked
  pointer sees no `mousemove` and a click lost on an unlit row reads as a
  dead screen), and a lit row is written in
  the light shade wherever the exe writes it so — LOAD GAME's labels it does
  not, and there the exe is followed (`[exe]`, above). A LIST screen chooses
  ONLY through that queue in its `advance` — never in `onClick`, or a lit
  row would fire twice — a row's hit band runs to the NEXT row, not to the
  letters' own height (art taller than the pitch had one row swallowing the
  next whole), and the settled-screen latch fires from `'arriving'`
  ALONE: `phase = 'here'` unguarded at the tick's end undoes a click-chosen
  leave in the very frame it began, because the click is chosen inside the
  tick now. A screen the pointer
  cannot drive reads as broken however faithful it is. **And the rule covers
  everything ADDED**: a new screen, overlay or interactive element ships with
  its `trackRows` boxes in the same change, or it is not finished — the whole
  debt was swept once (2026-08-26, "все добавляемые элементы мышкой тоже
  кликались") and must not accrue again. A key painted into backdrop ART
  still gets an invisible box over the painted words (the debrief's bar); an
  any-key screen takes a click anywhere as the any-key.
- `[exe]` **RETURN clicks**: `click3` at 60 after a select that came to
  something, never after the pad's (0x47EC51..0x47EC5D). Which presses click,
  screen by screen: [menu-return-click.md](menu-return-click.md).
- `[play]` **ONE PLAYER has three rows, and the third is the owner's.** Asked
  for on 2026-11-02: "a third bar under NEW GAME and LOAD GAME" that opens the
  proving ground, so testing does not start with `pow.swapMap('PROVING')`, and
  "The bar reads **PROVING GROUND**". The exe's screen 14 has two rows
  (`frontend/menus.js`, record 14, kind 1) and `fetext` has no such string, so
  this is not a reading, and **a later pass must not "correct" the menu back to
  two rows**. Choosing it needs no campaign save and writes none; leaving that
  battle lands on the main menu, as a skirmish does (`ui/onePlayer.ts`,
  [proving-ground.md](proving-ground.md)).
- `[exe]` **A battle launched off a menu is launched once.** The exe's launch
  is a navigation onto record 22 GAME ENGINE, and the navigate arm moves
  nowhere from a kind-10 record: the frontend loop exits there
  (`pigmap/notes.md`, 0x42C5A0), so a second press has no menu left to land
  on. Here a battle loads while the screen that launched it is still up and
  listening, so `ui/exitDoor.ts` stands for record 22: while a launch is under
  way another is refused, and a double click on PROVING GROUND opens one
  battle (senyaak/pigs-of-worldwar#147). MULTI-PLAYER's DONE needs no door:
  its screen leaves before it launches, and a screen leaving takes no second
  choice (`ui/kindTwo.ts`). A launch that does not open leaves the menu free
  to launch again — the original's cannot fail.
- `[exe]` **OPTIONS is record 2, the same machine, three bars.** The main
  menu's third item is action 1 to screen 2 (`frontend/fifty-two-menus.md`);
  record 2 wears kind 1, the layout of the main menu and ONE PLAYER
  (`frontend/single-player-chain.md`), titled `fetext` 17 OPTIONS over 21
  AUDIO, 22 CONTROLS and 23 CREDITS — the hand-written offsets 0x42F120 fixes
  up for screens 1 and 2, transcribed by `frontend/menus.js`. Like ONE PLAYER
  it has no entrance of its own: the kind-1 arm (0x421BC3) does not replay it
  between its screens, so only the plates turn over. Its two ways
  out are [menu-back-keys.md](menu-back-keys.md)'s. `ui/options.ts`.
- `[exe]` **SELECT TEAM is BUILT in front of the player**, and so is every
  kind-2 record (`frontend/select-team-machinery.md`, proved tick by tick by
  `frontend/select-team-motion.py`). From outside the family a toothed RACK
  swings in from the lower right, (1044, 1640) home on tick 10, drawn as one
  stretched blit turned half round over x 587..651, y 161..742
  (0x41B7F5, 0x41B809, 0x4241A6, 0x4241C8, 0x41D00C..0x41D078). In the same
  ticks the RIGHT-HAND GROUP — the info shelf shut on `info1`, the YES/NO box
  folded on `yesno01`, the pipes `mainbar0` and `mainbar1` — slides in from
  1224 to the right (0x41B75B, 0x424177; drawn by the widget pass's kind-2
  case 0x41E7CD..0x41EACD), the PANEL ARMS drift down from −150, the slow
  one, home on tick 38 (0x41B7C1, 0x424135), and the PIG on its turntable
  pops up from 1500 to 600 (0x41B6C1, 0x424369; `scaleY − 351` on both).
  The CONSOLE waits for the rack and then rises from kind 2's 546 — from
  BELOW — in three ticks (0x4241D8, 0x4241FF), on `2·⌊scaleY(E)/2⌋`; its
  `selcog` carriage is rebuilt from that height every tick, so the cog turns
  `selcog6 → 5 → 4 → 1` (0x41FC97); the cog sound (entry 5 at 20) plays
  once a counter passes `max(1, 8 − |v|)` with it moving (0x424209), and
  sparks fly off its right side while it is fast
  ([frontend-particles.md](frontend-particles.md)). The
  army plate, the lamp and a `select` frame round the lit name ride TWICE the
  console's travel and land on row 0 (0x41EB25..0x41EC40). Every spring here
  is called with no sound, so landing keeps its speed (`springSilent`,
  0x41FDEC). Leaving for a screen outside the family — the name entry, or
  BACKSPACE to ONE PLAYER, which navigates through the same leave (0x42DE40) — the
  console drops and the pig sinks to 2000 at 20 units a tick, and only then
  do the arms, the group and the rack go, all at once; done on tick 80
  (0x425663, 0x4256C6, 0x4257D1..0x4258D8). The family's own leave and kind
  17's are read and not built: no route of the remake's leaves a kind-2
  record for one of them. The arm's draw list is flushed last entry first
  (0x418489), so the rack lies lowest, the skirt over the console, and the
  widget pass over all of it. `ui/kindTwoMotion.ts`, `ui/kindTwoWidgets.ts`,
  `ui/kindTwo.ts`.
- `[gap]` **What SELECT TEAM's arrival does not build yet**: the name band's
  walk `name3 → name0` on arrival and to −3 on the leave (0x4240F2,
  0x4256A2), senyaak/pigs-of-worldwar#839;
  how the words move with the machinery, and the turntable's own draw
  (0x41B010) — they ride the console's travel today — senyaak/pigs-disasm#660.
- `[exe]` **MULTI-PLAYER is record 16 and wears SELECT TEAM's layout**, kind
  2 (`frontend/fifty-two-menus.md`): the same console, carriage, panel, rack,
  army plate and lamp, and the same motion, out of the one kind-2 draw arm
  (0x41CBE1) and the widget pass's kind-2 case; the reel and the lamp follow
  the lit row on every kind-2 record (0x427E42..0x427E64). There is **no pig
  and no turntable**: the display is switched on only by 0x426610, and none
  of its seven callers is on record 16's way (`frontend/multi-player-rows.md`).
  Six rows in the kind's boxes: TEAM A..D, DONE, NETWORK. **A TEAM row prints
  only its slot's word** — fetext 330 + the slot, PLAYER / CPU / OFF — with a
  running number per word counted from the top, so the exe's defaults read
  PLAYER 1, PLAYER 2, CPU 1, OFF; the words TEAM A..D are never printed by the
  rows (0x4292DA..0x42941D). The lit row is light (120, 120, 75), the rest
  plain (80, 80, 45) (0x429191); while NETWORK is lit the four TEAM rows go
  dark (30, 30, 25) (0x4292F2), and DONE and NETWORK go dark when the slots
  make no game, no PLAYER or fewer than two not OFF (0x429422..0x429466).
  `lib/game/multiPlayerRows.ts`, `lib/game/textShade.ts`, `ui/kindTwo.ts`,
  `ui/multiPlayer.ts`; ESC goes to the MAIN MENU, as any record with no parent
  of its own (`frontend/escape-and-pause.md`).
- `[exe]` **MULTI-PLAYER's slots start A and B PLAYER, C CPU, D OFF**
  (0x41AA77..0x41AAAB), the screen opens on DONE (0x42CFA4), a TEAM row's SELECT
  and RIGHT step it PLAYER → CPU → OFF and LEFT back (0x42B738), and DONE
  refuses with a crunch when the slots make no game (0x42BFCD) or closes them
  up and goes on (0x42BFE9): [multi-player-setup.md](multi-player-setup.md).
- `[exe]` **NETWORK opens NETWORK: CONNECT**, record 47 (action 1):
  [network-screens.md](network-screens.md).
- `[exe]` **Four plates at MULTI-PLAYER's left say who plays each slot**
  (`frontend/multi-player-pieces.md`, proved tick by tick by
  `frontend/multi-player-pieces.py`): `com_man` at x 8, y 114 + 78 a slot,
  with a gamepad `pcpad` on it for PLAYER and a chip `pcchip` for CPU; an OFF
  slot has none (0x41D099..0x41D282, 0x4242AD). The same plate squeezed to 40
  pixels fills the strip to the screen's edge (0x41D256). The pictures turn
  slowly, all together, 62 pixels wide to 53 and back twice in 58.5 ticks
  (0x41D0AE, 0x424331); the plates do not. They come from the left without
  waiting for the rack, a chip home on tick 6 and a gamepad on 7 (0x41B954). A
  slot stepped to another picture goes out to −250, changes it there and is
  home on tick 14; stepped back before it is out, it turns round where it is
  (0x4242DB..0x42431A). The leave takes all four to −300, off the screen on
  tick 3, the pictures no longer turning (0x42570A). The lit row plays no part.
  `ui/slotPlates.ts`, `ui/multiPlayer.ts`.
- `[exe]` **DONE opens MULTI-PLAYER SELECT LEVEL**, record 28: fetext 105
  over SURVIVAL-NOVICE, SURVIVAL-EXPERT, SURVIVAL-STRATEGY, DEATH MATCH,
  GENERATE and LEVEL SETUP, with a record of its own beside each item before
  anything is chosen: the level list, 31, beside the first four, 29 beside
  GENERATE and 17 beside LEVEL SETUP (0x42823B..0x42826E;
  `frontend/skirmish-level-select.md`). SELECT moves the cursor into the list,
  ESC and BACKSPACE out of it again (0x42C890, 0x42D9A2); ESC on the items is the MAIN MENU.
  SELECT in the list starts the lit level, a death match under DEATH MATCH and
  a survival game under the rest (0x42CA07, 0x4282BC). One lit row is carried
  from record to record as the item moves, cut to the last row of the one that
  comes (0x42822C..0x4282CF).
  **The lists**: NOVICE is PLAY1, PLAY2, LUNAR1, HELL3, HELL2, CREEPY2; EXPERT
  and DEATH MATCH are the same ten, ICEFLOW, ARCHI, DBOWL, MLAKE, LAKE, ICE,
  SEPIA1, ONEWAY, RIDGE, ISLAND; STRATEGY is BOOM, LECPROD, BHILL, BUTE, MAZE,
  CMASS, ARTGUN, DVAL2 (0x4D2B10..0x4D2ED0). Twenty-four maps: DEMO, DVAL and
  DEMO2 are in none.
  **A level the game's sides cannot play is written dark and the cursor jumps
  it**, the way it was going, round the ends (0x429B05..0x429B39,
  0x4282FB..0x428469): BOOM, LECPROD and BHILL are for two sides only, ARTGUN
  and DVAL2 for two or four, and the empty rows for nobody.
  **The picture** (`frontend/level-select-drawing.md`): the title on its plate
  from the first frame, the machine `lselpc` coming up under it at half the
  entrance (0x41E579..0x41E726), a lamp at each end of every item and a marker
  from the lit one to the list, and a bracket on a turning wheel that rides the
  list with its lit row, 8.56 px a frame (0x41EFF4..0x41F0D2). The lamps of the
  lit item blink while the cursor is among the items, the bracket while it is
  in the list, and the column the cursor is not in is dark. A move of the light
  is `click4` at 40.
  **The end of a skirmish comes back here**, lit on the item it was started
  from, the list on its row (0x42721D, `frontend/generate-cursor.md` § Back from
  a skirmish); from MULTI-PLAYER the first item is lit (0x42DCA0).
  **A level picked opens the PLAYER screen once for every side**, record 34,
  and START GAME on the last the battle
  ([multi-player-setup.md](multi-player-setup.md)).
  `lib/game/skirmishLevels.ts`, `lib/game/levelSelect.ts`, `ui/levelSelect.ts`,
  `ui/levelSelectDraw.ts`; specs `unit/skirmishLevels.spec.ts`,
  `unit/levelSelect.spec.ts`, `e2e/001/level-select.spec.ts`.
- `[exe]` **GENERATE has RANDOM GENERATED LEVEL beside it**, record 29: six
  items, fetext 113..118, SURVIVAL- and DEATHMATCH- CUSTOM, RANDOM and CODE,
  dark beside the items until SELECT goes in (0x42823B..0x42826E,
  0x42C890..0x42C8A9). Its cursor skips nothing and wraps over six
  (`frontend/generate-cursor.md` § Record 29). SELECT sets the game to a death
  match when the lit item is 3 or more (0x42C9F5..0x42C9FC), then: RANDOM makes
  a fresh code and opens the PLAYER screens (0x42BEC0..0x42BECD); CODE opens
  ENTER THE LEVEL CODE, record 11, the name entry with title fetext 47, eleven
  letters, the alphabet fetext 784 (`frontend/name-entry.md`), whose accept
  opens the PLAYER screens with the code typed; CUSTOM brings CUSTOM LEVEL
  OPTIONS, record 46, to stand beside GENERATE in 29's place, on its first row
  (0x42D2D0..0x42D2D6), and makes a fresh code (0x42D2DC). Record 46 is title
  fetext 153 over eight rows, each a label `276 + row` in the cursor's colours
  and its value `base + state` always in (90, 90, 70) on one line, and
  GENERATE, fetext 154 (0x4299E8..0x429AE1); nine rows, wrapping (§ Record 46).
  SELECT on a row and RIGHT step it +1, LEFT −1, with wrap, each with `INDU006`
  at 50 (0x42B6D0, 0x42B96D..0x42B9E4); SELECT on GENERATE opens the PLAYER
  screens for a custom level (0x42CAB5..0x42CAD2). The rows stand from one
  visit to the next. BACK on record 46 goes to the items with 46 beside
  GENERATE until the lit item moves. BACK from the first side's PLAYER screen
  is RANDOM GENERATED LEVEL again
  ([multi-player-setup.md](multi-player-setup.md)). START GAME launches the level
  ([generated-level.md](generated-level.md)). `lib/game/generateItems.ts`,
  `lib/game/generated/customLevel.ts`, `lib/game/levelSelect.ts`,
  `ui/levelSelect.ts`, `ui/nameScreen.ts`; specs `unit/generateLevel.spec.ts`,
  `e2e/001/generate-level.spec.ts`.
- `[gap]` **What GENERATE's screens do not do yet.** The click record 46's
  arrival makes, two from DEATHMATCH-CUSTOM: senyaak/pigs-of-worldwar#924.
- `[exe]` **LEVEL SETUP has FIELD CONDITIONS beside it**, record 17's six
  rows, which SELECT goes into ([field-conditions.md](field-conditions.md)).
  DEATH MATCH plays the score game ([death-match.md](death-match.md)).
- `[exe]` **The network game's list keeps to the two-side levels** whatever the
  game holds (0x428354..0x4283B5): [network-screens.md](network-screens.md).
- `[exe]` **QUIT asks first, on the kind-12 confirm box.** QUIT APPLICATION
  (record 1's item 3, action 1 to screen 43) and ESC on the main menu
  (0x47ECFC) open record 43, fetext 148 REALLY QUIT APP? over 149 YES / 150
  NO; ESC on the squad, record 12, opens record 24, fetext 87 REALLY QUIT?
  over 88 YES / 89 NO (0x47ECE1 → 0x47ED73). Both are the box PLAY TRAINING
  MISSION? is — same furniture, same motion, same sounds, opening on YES
  every visit (0x42DCA0) — and only the words and the answers differ
  (`frontend/confirm-box.md`, `frontend/escape-and-pause.md`, the words by
  `frontend/menus.js`). Record 43: YES is action 1 to record 42, kind 19,
  whose KIND the frontend pump returns as the app's exit code (0x4272F9), so
  the app quits; NO is the back routine, to the main menu; **ESC on it quits
  too** (0x47ED11..0x47ED18) — ESC twice on the main menu leaves the game.
  Record 24: YES is action 1 to record 1, the MAIN MENU; NO is the back
  routine, to the squad; ESC is the arm's general case, record 24 being none
  of the five it names and the squad under it no overlay, so the MAIN MENU
  (0x47ED2B → 0x47ED5F). ESC is a navigation, so the screen left runs its
  leave first (0x42DE40): the main menu climbs out on ESC as it does on a
  choice. `ui/confirmBox.ts`, wired in `main.ts`.
- `[exe]` **Going forward lights the first row, going back keeps the row.**
  A navigation puts the record it opens on its item 0 (0x42DD97): NEW GAME's
  bar on ONE PLAYER, the first bar of the MAIN MENU and of OPTIONS, START
  MISSION on the squad. ESC to the main menu is a navigation. The back routine
  leaves the row (0x42DC54..0x42DC59), and so does NO, which is the same
  routine, and the name entry closing over the squad (0x42DC47..0x42DC4C). On
  the squad come back to from another screen, only the lit pig's column has its
  dial on that pig, the other's on its first slot (0x41B391..0x41B3A3,
  0x427EB6..0x427F6D); after a rename both stay (0x41B28C..0x41B2D2)
  (`frontend/confirm-box.md`, `frontend/squad-without-army.md`). `ui/way.ts`;
  spec `unit/litRow.spec.ts`.
- `[exe]` **The squad can be opened with no army made since the launch**: LOAD
  GAME, ESC, BACKSPACE on the main menu, and NO on REALLY QUIT?
  ([menu-back-keys.md](menu-back-keys.md)). It comes up with START MISSION lit,
  the row a launch builds it on (0x42F2AB..0x42F2B0). It has no team name, 0
  points, a headstone in each of the eight slots (but for the first `[gap]`
  below) and BOOT CAMP as the next mission, on the board with a slot lit as well (0x428968..0x42896E); SELECT on a slot only
  clicks (0x42BC97..0x42BCA6), and START MISSION asks PLAY TRAINING MISSION?
  (`frontend/squad-without-army.md`). `lib/game/noArmy.ts`; specs
  `unit/litRow.spec.ts`, `e2e/001/squad-without-army.spec.ts`.
  - `[gap]` Until SELECT TEAM or CREDITS has been opened since the launch, a
    slot or two of it, by the language (the fourth on the left in English), has
    neither headstone nor portrait in the exe, only a badge beside an empty
    place: a start-up error's text is taken for a pig, in German one with a
    name (0x41D2D7..0x41D2E5, 0x41D3A2..0x41D3DF). After either all eight have
    their headstones (0x427E0F..0x427E2D, 0x424B46..0x424B56); here they always
    have.
  - `[gap]` SAVE ARMY from there writes the slot as it is (0x42C399), and LOAD
    GAME refuses it unless SELECT TEAM or CREDITS was opened first (0x42D36A);
    here it writes nothing. What the launch does with no pigs is not
    read; here both answers open the training ground.
  - `[gap]` The exe's front end has one army for all its screens, so after
    SELECT TEAM or MULTI-PLAYER this squad shows theirs (0x42BC42, 0x42CF8D);
    here those keep their own.
- `[exe]` **YES and NO on PLAY TRAINING MISSION? both LAUNCH; neither goes
  back to the squad.** START MISSION asks record 39 only while the campaign
  stands at position 0 (0x42C10E). YES is action 1 to record 22, the launch,
  with the position untouched, so the training ground; NO writes the position
  to 1 and takes the same navigation to record 22 (0x42C37E), so the mission
  after it, ESTU, through the map chain like any other START MISSION. The
  tutorial flag stays down on NO: skipped is not finished
  (`frontend/confirm-box.md`). `answerTraining` in
  `lib/game/save.ts`, wired in `main.ts`; spec `unit/save.spec.ts`.
- `[exe]` **ESC on PLAY TRAINING MISSION? is the MAIN MENU, BACKSPACE the
  squad.** ESC is the arm's general case, record 39's parent, the squad,
  carrying no overlay link (0x47ED2B → 0x47ED5F): no REALLY QUIT? between, and
  no sound of its own. BACKSPACE, and the pad's back button, which has no ESC
  beside it, is the back routine 0x42D790: the squad, START MISSION still lit.
  The main menu is left linked to the question (0x42DE60), so BACKSPACE there
  asks it again (`frontend/confirm-box.md`). Wired in `main.ts`; spec
  `e2e/001/quit.spec.ts`.
- `[exe]` **A team named NAUGHTY PIGS gets CHEAT LEVEL SELECT** — record 44,
  kind 2, fetext 151 — from START MISSION in place of the next mission
  (`frontend/cheat-mission-select.md`). Every entry to the squad compares the
  team's name with fetext 747, NAUGHTY PIGS, letter for letter, and raises a
  flag on a match (0x42B1F0, 0x42B253); START MISSION's arm tests it after
  the position, so the flag wins over PLAY TRAINING MISSION? at position 0
  (0x42C10E..0x42C12A). The name can be typed because a team's name takes
  THIRTEEN letters (0x42CFBD; `lib/game/nameEntry.ts`). The list is the
  campaign's 26 maps by their RAW names in campaign order, CAMP, ESTU, ROAD,
  TRENCH… (0x427DE1, 0x429280: the tables 0x4D17F0 and 0x4D1990), on SELECT
  TEAM's console. The lit item is PINNED to the fourth box and the list
  scrolls past it: the record's row is held at 3 and every move folds into a
  cursor clamped to 0..25, no wrap (0x427D96..0x427DF1); the items within
  three of the cursor fill boxes 0..6 (0x4291D8..0x42920C), so the reel, the
  lamp and the frame stay parked on box 3 — the reel walks there on arrival,
  five frames a box, and clicks as it lands, and a move makes no sound of its
  own. Every row is PLAIN, the lit one too (0x429191..0x4291BA). The list
  opens on the campaign's position (0x42D2AC, folded by the arrival's
  selection call, 0x42A4F6..0x42A502). SELECT on any row goes to the launch
  (0x42BC0C..0x42BC15), which plays the lit mission and WRITES it into the
  campaign's position (0x41A2D5..0x41A2F7): the cheat moves the campaign, up
  or down, and the mission chain runs as for any position. ESC opens REALLY
  QUIT? (0x47ECE1), whose NO comes back to the list, opened anew on the
  position (0x42DE40 back-links the box to the record it left).
  `lib/game/cheatLevelSelect.ts`, `ui/cheatLevelSelect.ts` on `ui/kindTwo.ts`'s
  scrolling mode, wired in `main.ts`.
- `[play]` **CHEAT LEVEL SELECT's pointer**, under the rule above that the
  mouse works every menu: the lit box never moves, so hovering lights
  nothing; the wheel is UP and DOWN, and a click names the item under it,
  which the list walks to an item a tick and plays. The exe has no pointer;
  this is the remake's.
- `[gap]` **Whether the squad's PIG stands on CHEAT LEVEL SELECT's
  turntable**: the squad's update switches the pig display on (0x424E2B) and
  its leave (0x425E50) does not call the reset 0x426740, so the display may
  still be on when record 44 arrives; nothing read settles it, and none is
  drawn: senyaak/pigs-disasm#726.
- `[exe]` **A team named NAUGHTY PIGS has 99 promotion points** at every
  compare: the same match stores 99 over whatever the team had (0x42B24D,
  `frontend/mardy-pigs.md`). `lib/game/squadEntry.ts` has when, `naughtyPoints`
  in `lib/game/cheatLevelSelect.ts` the store, wired in `main.ts` (`toSquad`);
  `unit/squadEntry.spec.ts`, `unit/spendCoins.spec.ts`,
  `e2e/001/cheat.spec.ts`.
  - **Every navigation to the squad compares**, forward (0x42DDD0) and back
    (0x42DBB2): a new team's name, LOAD GAME, SAVE ARMY saved or not, NO or
    BACKSPACE on a quit question, BACKSPACE on the level select, and the return
    after a battle (0x426FDE). A pig's RENAME accepted does too, on the team's name
    (0x42B190).
  - **An overlay closing onto the squad does not** (0x42DBAA): PROMOTE, CAREER
    PATH, SWAP POSITION, a RENAME given up. So a point spent stays spent until
    the squad is left or a pig's RENAME is accepted.
  - **After a win the award is no extra**: it is on the points before the
    compare (0x484EFF) and its coins still fly, so the board opens at 99 less
    the award and climbs back to 99 (0x419762, 0x4197E2).
  - **A team that has just gone round has its 99 as MARDY PIGS**: the compare
    runs before the lap test writes that name
    ([campaign-lap.md](campaign-lap.md)).
  - The match also writes 1 to the team record's `+0x29F` (0x42B35B). It marks
    the record, not the team: it is cleared once a launch (0x41AA33) and
    overwritten by a LOAD, so a team begun later in the same run carries it
    too, into its save. No reader of it was found (`frontend/mardy-pigs.md` has
    the searches and their limits), and the remake has no such mark.
- `[gap]` **The level select's flag outlives the name on one entry.** On the
  return that names a NAUGHTY PIGS team MARDY PIGS, nothing compares the new
  name (0x4270A6), so START MISSION still opens CHEAT LEVEL SELECT until the
  squad is entered again (0x42C11E). The remake's START MISSION asks the name
  and plays the next mission; the promotion hint has the flag (0x42CCC0).
  senyaak/pigs-of-worldwar#1754.
- `[exe]` **A team named MARDY PIGS becomes TEAM LARD**
  (`frontend/mardy-pigs.md`). The same compare matches the name against
  fetext 749, MARDY PIGS, letter for letter, when the squad is entered and
  when a name typed on record 13, 15 or the PLAYER screen is accepted
  (0x42B1F0, 0x42CEAD, 0x42B190), and on a match remakes the team as nation 6
  unless it is nation 6 already (0x42B2AF, 0x42B2C4 → `Team::Create(6)`
  0x482660): named fetext 226, TEAM LARD; eight Grunts, each one of Team
  Lard's twenty rows (fetext 227 + row, SIMON … SWEETY; face, identity and
  language from the table 0x4D33A0), no identity twice among the eight, the
  roll counting the old team's identities in the slots not yet rolled; back
  at boot camp with no points, no career chosen and no drafts; the 26
  enemies drawn again, which with nation 6 takes them from all six nations,
  boot camp the French ((6 + 1) mod 6, 0x41A409) and FINAL Team Lard
  (0x482976..0x482988, 0x4829B7). In battle the team wears skin 6 — the Lard
  uniform and hat, the relaxed eyes angry — and each pig speaks with its
  row's identity and its row's nation's tongue. On a MULTI-PLAYER side the
  rename makes it TEAM LARD on the spot, all eight pigs Lard Grunts, the
  nation the screen keeps for the side untouched, so CHANGE TEAM steps on
  from the nation it had ([multi-player-setup.md](multi-player-setup.md)).
  `mardyCampaign` and `mardySide` in `lib/game/mardyPigs.ts`, the rows in
  `lib/game/nameRoll.ts`, wired in `main.ts`; specs `unit/mardyPigs.spec.ts`,
  `e2e/001/mardy.spec.ts`. The scanner's brown blip is a defect
  ([exe-fixes.md](exe-fixes.md)).
- `[gap]` **Team Lard's uniform picture behind the squad's and the PLAYER
  screen's portraits** (FEBMP 185, 0x41B200) is not drawn; the portraits lie
  on the backdrop every team gets: senyaak/pigs-of-worldwar#1364.
- `[exe]` **Team Lard's cross in the targeting view is blue**, (0, 39, 211)
  (0x440B34..0x440C23, 0x4C2E9C; [weapons/target-crosses.md](weapons/target-crosses.md)).
- `[exe]` **CREDITS goes to CREDITS**, record 45, kind 16
  (`frontend/credits.md`). The bare backdrop: kind 16 has no draw arm and no
  title (0x41E71C, 0x428B73), and the pig display its update sets up draws
  nothing on screen 45 (0x418D47) — no pig, no voice, no sound of its own.
  The words are 18 rows, record 45's item count (0x4C0F9C): NAME fetext
  503 + 2i at x 100 and ROLE 504 + 2i at x 500 of the frontend's units, row
  `i` at the scroll's y + 80i, both LEFT-aligned in **CHARS3**, plain
  (0x4290CA..0x429173); with no −25 on this kind the columns stand at 62 and
  312 pixels. A row is drawn while its y is −50..900 (0x4290E8). The scroll
  is the WALL CLOCK's: `y = 1000 − ms/10 − 1` from the first tick, 100 units
  — about 58.5 pixels — a second up the screen, put back to 1000 once under
  −9440 (0x424AD8..0x424B1A), so WAR HEROES rises into view about 1.8 s in,
  MATT DONKIN / VERSION CONTROL leaves the top about 24 s in, and the bare
  backdrop stands until the list starts again at 104.4 s. The words wait ten
  ticks on the way in (0x424B33). SELECT goes back to OPTIONS (0x42D790), ESC
  to the MAIN MENU (0x47ED5F), the arrows do nothing (0x428462); on the way
  out the words go at once and the backdrop stands eleven ticks (0x425E27).
  `lib/game/credits.ts`, `ui/credits.ts`. Only 18 of the 75 pairs fetext
  holds are drawn, built as the exe has it ([exe-fixes.md](exe-fixes.md)).
- `[play]` **CREDITS' pointer**, under the rule above that the mouse works
  every menu: a click anywhere is SELECT, back to OPTIONS. The exe has no
  pointer; this is the remake's.
- `[exe]` **CONTROLS goes to CONTROLLER SETUP**, record 41, kind 15
  (`frontend/controller-setup.md`). One poster at (156 + scaleX(x), 25), its
  seven frames `pckey000..004`, then `pckey006`, then `pckey005`: the loader
  stores the last two swapped (0x4236F5, 0x4236FA), so it rests on `pckey005`,
  the board facing the player with its cells under the words
  (`ui/controllerPoster.ts`). It arrives 200 to the right, UNROLLS a frame a tick
  with `Indu013` on frame 0, slides home once past frame 2 (gain 2, damping
  11, cap 20) and shows its words on frame 6 (0x425114); it leaves the other
  way, the words gone at once, out to 500 and rolled back up past 400 with
  `Indu013` again (0x426304). The words: fetext 145 CONTROLLER SETUP and six
  of the twelve rows, fetext 349..360, each with its key's name (fetext 361 +
  the code's place in DirectInput's table 0x4C0110, else 458 UNKNOWN KEY) and,
  from ACTION down, JOY BUTTON and the pad mask's lowest bit + 1 under it; all
  centred in the exe's boxes, plain shade, riding the poster. The window keeps
  the light (0x4280FA) and is not reset on the way in, the light is
  (0x42DD97). UP and DOWN move the light, CLAMPED, with `click1` and `Indu013`
  both, LEFT and RIGHT `click1` alone (0x42A140); the lit label blinks, 11
  ticks off and 10 on (0x42DF0E). SELECT arms a CAPTURE (0x42CB02): every key
  goes to it, ESC and RETURN too, the lit key blinks with its label, and after
  a frame with nothing held the lowest key down — or the pad's buttons, from
  ACTION down — is bound; a key held elsewhere swaps into the old one's place
  (the first such word, 12 and 13 passed over), a button mask into every
  word that held it (0x42E100..0x42E305). ESC leaves for the MAIN MENU, not
  OPTIONS: record 41's parent is no overlay link (0x47ED5F).
  `lib/game/controllerSetup.ts`, `lib/game/controlBindings.ts`,
  `ui/controllerSetup.ts`, the bindings in force `input/bindings.ts`.
- `[exe]` **A rebound key is the battle's at once, and a rebound pad button the
  battle's and the menus'** (0x485CDE, 0x485CFE, 0x42E2FD;
  [input.md](input.md)). The bindings ride the army's save
  ([saves.md](saves.md)).
- `[exe]` **Nothing pressed on CONTROLLER SETUP moves the poster**: the
  update's second walk, half up to frame 3 and back, never runs in the shipped
  game (`frontend/controller-setup.md`, 0x425189). It unrolls once on the way
  in, stands, and rolls up once on the way out.
- `[play]` **CONTROLLER SETUP's pointer**, under the rule above that the mouse
  works every menu: hovering a row walks the light to it, a click on the lit
  row is SELECT, the wheel is UP and DOWN — the pointer's only way to the six
  rows the window hides — and a click off the poster is ESC. The exe has no
  pointer; this is the remake's.
- `[exe]` **AUDIO opens VOLUME CONTROL OVER OPTIONS** — record 20, kind 7,
  linked by action 2 the way the pig menu is, so the machine stays, keeps
  updating, dims and is pulled UP to −180 while the `vol00` panel springs
  in from below (`frontend/options-family.md`; 0x424FEE, 0x41DEE3). Four
  rows, fetext 75..78: MODE prints MONO / STEREO / SURROUND (334 + mode),
  VOICES OFF / ON (306 + voices), each seven spaces after its label on the
  same line, the labels printed from their boxes' LEFT edge (0x429598), the
  lit one's value flashing dark; MASTER and SFX are two `vollit` knobs at
  `230 + trunc(25v/2)`, `v` the slider widget's frame walked to the value a
  step a tick, so a knob SLIDES (0x41EE39, 0x428003). LEFT and RIGHT step
  (0x42B380): MODE wraps with `Indu006` at 50, the sliders stop at 0 and 10
  with Crunch, an SFX step previews COINFLIP, SPARKS02, STEAM001, COINDROP
  in turn, VOICES ON previews STEAM002 at full sfx; SELECT steps MODE only;
  UP and DOWN wrap. A step hands the engine its own row's setting and no other
  (0x42B3C6, 0x42B444, 0x42B4E0, 0x42B5B0), master and sfx TIMES TEN and
  VOICES as the speech flag; VOICES stepped to ON puts the army's SFX back too
  (0x42B580..0x42B597). BACK slides the knobs home, then the panel
  drops away and the machine falls back (0x4261C5). `lib/game/volumeControl.ts`,
  `ui/volumeControl.ts`. **The pause opens on the engine's levels**, which
  this writes too (`audio/mixer.ts`, `engineMix`).
- `[exe]` **VOLUME CONTROL's knobs are the army's own four bytes**, saved
  and loaded with it ([saves.md](saves.md)). `[gap]` What MODE does to the
  sound (engine `+0x16`, 0x43DF20) is not built, senyaak/pigs-of-worldwar#983:
  it is shown and kept, and changes nothing heard.
- `[exe]` **The front end hands the sound engine its levels each time it
  opens** (`army/header-fields.md`; `audio/armySound.ts`, called from `show` in
  `src/renderer/src/main.ts`; `unit/armySound.spec.ts`,
  `e2e/001/volume.spec.ts`, `e2e/001/saveArmy.spec.ts`):
  - **At the program's start MASTER and SFX are 80, MODE is STEREO and the
    speech is on** (0x426E09..0x426E39). The army is filled from the engine
    after that (0x426F02 → 0x4822C6..0x48231B), so VOLUME CONTROL opens on 8
    and 8, and the first battle plays at 80.
  - **Every later opening hands it the army's MASTER and SFX TIMES EIGHT**,
    VOICES and MODE as they are (0x426E43..0x426EA3): after a battle, once the
    debrief or the results page is left, whatever its end was, and after the
    film show played in place of a mission (0x47E894..0x47E89B). VOLUME
    CONTROL still shows the army's own numbers, and a step of a knob applies
    that knob TIMES TEN again (0x42B43E, 0x42B4D4). A defect of the exe, and a
    new team made meanwhile inherits it: [exe-fixes.md](exe-fixes.md).
  - Moving from screen to screen in the front end changes nothing.
  - DEMO MODE's way back, which fills the armies again (0x426F26), is not
    built: nothing in the exe starts it (`frontend/watch-only-flag.md`).
- `[play]` **VOLUME CONTROL's pointer**, under the rule above that the mouse
  works every menu: hovering lights a row a tick at a time, a click on MODE
  is its SELECT and on VOICES flips it, a press or a drag on a slider's row
  walks that knob to the pointer a step a tick, and a click off the panel is
  the back key. The exe has no pointer; this is the remake's.
- `[exe]` **A screen starts from its KIND's pair, and nothing of it is drawn
  while it stands there.** The tables 0x4C09B8 (x) and 0x4C0A18 (y) are indexed
  by the record's kind, never the record: the machine's kind 1 is (0, −650),
  record 14 ONE PLAYER included, the kind-2 screens' y 546, and NAME ENTRY's
  kind 0 (−800, −250) (`frontend/name-entry-motion.md`). The per-frame function
  goes past a record's words and arm both while its origin equals its kind's
  pair, x and y (0x4278A0..0x4278BB); the backdrop is no record's and stays
  (0x418BC0). So NAME ENTRY opens on the bare backdrop until its first tick
  puts it at (−400, −90), and is then drawn to the last tick of its leave,
  which ends on y alone with x at −372 (0x4261AC). `ui/nameMotion.ts`;
  `unit/nameMotion.spec.ts`, and the blits counted in `e2e/001/name.spec.ts`:
  from the start pair every piece misses the canvas, so the pixels cannot tell.
- `[exe]` **NAME ENTRY's grid is ten letters across and five rows down, and
  the three keys are an eleventh column**: the DELETE icon, the SPACE icon and
  the word OK (fetext 462). `frontend/name-entry.md` § The grid: the text
  object works the shape out from kind 0's item box, (360, 230) 230 + 80 ×
  350, and two CHARS2 glyphs (0x4313B6..0x431409); the cells are 16 apart
  across and 34 down (0x43148C..0x4314BA, 0x43143B, 0x4314FB), each letter
  centred in a 7-wide cell; the keys' pens are x 164 (0x431520), the two icons
  blitted 2 above theirs (0x431D2A). The origin is the screen's own x and y,
  squeezed once, so at rest the grid's top-left is (225, 174) and the keys
  stand at x 389. `ui/nameGrid.ts`; `unit/nameGrid.spec.ts` and the paint
  check in `e2e/001/name.spec.ts`. The seven by six built before came off a
  screenshot of the PS1 version; the owner put the PC one beside it and
  settled it for the exe on 2026-11-29 (senyaak/pigs-disasm#75): "а вот второй
  с пк) и там всё верно) так что екзешник прав".
- `[play]` **NAME ENTRY's pointer**, under the rule above that the mouse
  works every menu: its boxes tile the grid a step each, 16 × 34 around a
  letter's cell and an icon's width plus the same margin for a key. The exe
  has no pointer; this is the remake's.
- `[exe]` **NAME ENTRY's lit cell blinks**, six frames in ten for a letter or
  OK (0x431650, 0x4318AB) and seven for the DELETE and SPACE icons (0x431C51;
  `frontend/name-entry.md` § The layout). It is in the shade of every other
  cell, with no box round it. The count runs on across the cursor's moves:
  `litCellShows` in `lib/game/nameEntry.ts`.
- `[exe]` **The name being typed is a line of small letters over the grid**,
  16 tall in the plain shade, centred on x 315 with its top at y 88, riding the
  panel (`frontend/name-entry-line.md`). It and the grid appear one tick after
  the panel is wholly open and are gone on the first of the leave
  (`[0x512EB0]`: 0x424F7F..0x424FA2, 0x4260B5..0x4260C3;
  `frontend/name-entry-motion.md`). `lettered` in `ui/nameMotion.ts`,
  `ui/nameScreen.ts`; `unit/nameMotion.spec.ts`, the paint checks in
  `e2e/001/name.spec.ts`.
- `[exe]` **NAME ENTRY opens on OK with the old name blinking**, on for 20
  frames and off for 21 (0x42869B..0x4286CD): the pig's, the team's, or for a
  new team its nation's (0x42CFE7..0x42D032). The first letter, SPACE or DELETE
  lets go of it (0x42AFF2, 0x42B098, 0x42B0B3); from then on the line is what
  was typed and dots up to the maximum, steady. The level code has no old name
  and starts on its eleven dots (0x42CE8C).
- `[exe]` **ENTER before any of those keys keeps the old name** (0x42B033 →
  0x42B085), and a side's pig that kept its name is not marked as renamed
  (0x42B118..0x42B11E). After one of them ENTER on an empty line is refused with
  sound 21, `Crunch`, at 100 over the keypress's own click
  (0x42B03B..0x42B050); on the level code from the start.
- `[exe]` The two blinks count display refreshes, the exe's front-end frame
  (`scale/frontend-frame-rate.md`): one step an animation frame.
- `[gap]` **NAME ENTRY's entrance and leave run on the battle's 40 ms step**, as
  the other front-end screens' do, where the exe steps them once a display
  refresh (`scale/frontend-frame-rate.md`):
  [#1807](https://github.com/senyaak/pigs-of-worldwar/issues/1807).
- `[gap]` **ESC over a pig's or a side's name entry is silent.** In the exe it
  runs the back routine until the screen shuts, which first deletes what was
  typed a letter at a time, each with its `click1` (0x47ED39..0x47ED54;
  `frontend/name-entry-back.md` § ESC). The name is given up either way.
- `[gap]` **ESC pressed right after RENAME freezes the exe.** Here the press is lost
  while the pig menu leaves (`ui/pigMenu.ts`), the name entry opening only after it;
  from the entry's first frame on ESC closes it, its entrance included. The
  exe's defect, in [exe-fixes.md](exe-fixes.md),
  [#1805](https://github.com/senyaak/pigs-of-worldwar/issues/1805). It waits
  on what a screen coming in does with a key,
  [#1622](https://github.com/senyaak/pigs-of-worldwar/issues/1622).
- `[exe]` **A to Z and SPACE of the keyboard type** on all three NAME ENTRY
  screens (0x47EBDC..0x47EBFA; `frontend/name-entry-back.md` § A key of the
  keyboard). The key is pressed as its cell is, with the same click, a full
  name included, and the cursor then stands on OK, so RETURN accepts
  (0x42E440..0x42E4F8). The level code looks its letter up in its own alphabet
  (0x42E475..0x42E48C). Digits and the other marks type nothing and are the
  grid's alone; BACKSPACE is BACK. A key held down types once, and one pressed
  while another is down types nothing (0x47EB68..0x47EB7B). The letters are
  taken while the screen still comes in: their press asks only that the
  current record is the one shown (0x42AF61..0x42AF69). `type` in
  `lib/game/nameEntry.ts`, `input/nameKeys.ts`; `unit/nameEntry.spec.ts`,
  `unit/nameKeys.spec.ts`, `e2e/001/name.spec.ts`.
- `[gap]` **BACK is refused until NAME ENTRY stands**, where the exe refuses it
  only while its settled flag is down (0x42D791..0x42D7A7):
  [#1622](https://github.com/senyaak/pigs-of-worldwar/issues/1622).
- `[exe]` **A name is judged and kept as typed.** After a key ENTER refuses only
  an empty buffer and otherwise copies the buffer whole to its destination (0x42AF50:
  0x42B03B..0x42B050, 0x42B052..0x42B083; `frontend/name-entry.md`
  § The alphabet, `frontend/level-code.md`). SPACE is byte 1, not 0, so a
  name of one SPACE passes, and spaces at either end are kept: `press` in
  `lib/game/nameEntry.ts`, and for a pig of the squad `renamePig` in
  `lib/game/promotion.ts`.
- `[deliberate]` **The mouse works the menu, and the original's does not.**
  Hovering lights a bar, clicking chooses it. The original is keyboard and pad
  only (it even ships `nomouse.com`); this is the remake's convenience, and so
  is F1 for the asset browsers, which are not a screen the original has.
