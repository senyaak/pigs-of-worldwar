# The exe's defects, and the patches that fix them

A defect of the exe is a place where its own code is written to do something
and a mistake in it stops it. The remake handles every defect the same way
([../roadmap.md](../roadmap.md), the owner's order of 2026-12-04):

- **The core builds the defect as the exe has it**, in rc1 too. The core
  carries no fix.
- **The fix is a patch over the core**, made after rc1 and shipped in rc2.
  Each patch is the narrowest change that lets the exe's own code do what it
  was written to do. It takes every value it needs from the exe too: a field
  the fix reaches before the exe writes it gets the value its readers and
  writers name.
- **A fix already written stays in the code switched off.** The core runs
  without it, and a spec that needs it switches it on. A statement of what a
  patch does is tagged `[exe-fix]`.
- **A defect is listed here and never put to the owner.** A fix of one is
  never widened into a redesign.

## Patches already written

- **The computer walks.** On the PC release a computer pig never walks on its
  own:
  - Every walk goes through the clamp 0x44A170, which keeps the goal inside
    the map.
  - It then goes through the path search's bounds test 0x461AD8..0x461B0F,
    which refuses every goal inside the map.
  - So the search never runs, the walk 0x444920 fails on its first step, and
    the pig fires from where it stands or drops its plan (`ai/walk.md`
    § The refusal; `ai/walk-goals.py`: all 3028 opening walks of the 61 maps
    are refused).

  The core builds the refusal as the exe has it (`lib/game/pathSearch.ts`,
  `exeBounds`), pinned by `unit/pathSearch.spec.ts`, `unit/grunt.spec.ts`
  and `e2e/002/computer-walk.spec.ts`: in the shipped game no computer pig
  walks. So two computer sides with no clear shot at each other can go on for
  ever ([computer-standoff.md](computer-standoff.md)).

  The patch is built, switched off: `walk` in `lib/game/patches.ts`, the one
  place that says which patches are on, and `lib/game/walkPatch.ts`, its code.
  The rest of the walk is whole in the exe. `[exe-fix]` The patch turns the
  test the right way round (`passesBounds`), and the walk it lets run is
  [computer-walk.md](computer-walk.md).

  The walk reads two fields the exe never writes before it reads them. The
  patch gives each the value its reader and its writers name
  (senyaak/pigs-disasm#277, `ai/walk-state.md` § What the two early reads
  expect):
  - `[exe-fix]` `[ai+0x116]`, the bearing the side last aimed on, before the
    side's first aim of the battle, gets the bearing from the pig to its
    target in the solver's measure. That is what the aim stores once it runs,
    without its error (0x448598; `firstBearing`). Without the patch the core
    gives the word no value; its search refuses every goal, so every word
    gives the same answer (`unit/shotLine.spec.ts`).
  - `[pig+0x80]`, the pig this one last dealt with, before its first write,
    reads as 0, the exe's own "no one" (0x447C3C). The core already holds no
    pig in a field it never wrote, the remake having no heap leftovers, so
    the patch changes nothing there (`lib/game/walkMemory.ts`, `dealtBy`).

  These are pinned by `unit/shotWalk.spec.ts` and `unit/grunt.spec.ts`, which
  switch the patch on.

  The walk of a plan into a building or a vehicle destroyed since the think
  reads its goal and radius out of the freed object (0x445086..0x445103,
  0x445236..0x445291; `ai/plan-mount-freed.md`). On the PC the walk refuses
  every goal, so what it reads changes nothing and the plan is dropped for the
  next. `[exe-fix]` The patch drops it the same, the walk's own −2 for a goal
  it cannot go to: what a freed object holds is the heap's, not a value any
  writer gives (`freed` in `lib/game/boardArm.ts`).

  The walk out of a building or a vehicle destroyed since the think reads it
  the same way, in the advance and in the facing at the walk's end
  (`ai/executor-arms.md` § 0x447A50 for kinds 0x100, 0x400 and 0x10000).
  On the PC neither changes the answer. `[exe-fix]` The patch takes the
  advance as choosing no point and the pig as not turning to face it
  (`lib/game/leaveWalk.ts`).

- **The pause menu's volume level never shows.** A volume's bar is written
  twice at the same point: its red fill, one `I ` per five of the level,
  then the full twenty-cell track in the row's own colour over it — 0x45AE57
  then 0x45B0BF on the lit row, and the unlit rows' pair the same way,
  (0x80,0x28,0x28) then grey 0x80 (0x45B16C, 0x45B232). The code works out
  and colours the level only for the track to cover it, so in the shipped
  game every bar shows twenty white or grey ticks whatever the volume
  (`frontend/escape-and-pause.md` § The bar's two passes and their colours).

  The core draws it as the exe has it: `barPasses` in
  `lib/game/pauseMenu.ts`, drawn by `ui/pauseMenu.ts`, pinned by
  `unit/pauseMenu.spec.ts` and `e2e/002/pause.spec.ts` (no red inside a bar
  at a volume of 100).

  The patch is built, switched off: `pauseBar` in `lib/game/patches.ts`.
  `[exe-fix]` It draws the track first and the fill over it, so the level
  shows red over its row's track.

- **The second team never wins the skirmish table's big awards.** Three of
  the award tests ask "is there a best pig" by comparing its side with 1
  instead of −1 — `cmp ebp,1` at 0x483E75, and the same at 0x483F0F (the
  best turn's side) and 0x483ED4 (the most damage's side); the −1 test meant is
  at 0x483F42 (`debrief/skirmish-table.md` § The special award). So team 1's
  pigs never get THE ANNIHLATOR!!!, TRIPLE RIP REAPER!!!, MASTER SADIST!!! or
  DOUBLE DEATH DEALER!, however well they did; teams 0, 2 and 3 are not
  touched.

  The core builds it as the exe has it: `skirmishTable` in
  `lib/game/skirmishTable.ts`, pinned by `unit/skirmishTable.spec.ts`.

  The patch is built, switched off: `awardSide` in `lib/game/patches.ts`.
  `[exe-fix]` The three tests compare with −1, so the best pig of any side
  can win them.

- **Four maps' trees are not there to be seen at High Detail.** High swaps
  each placed tree for an "H" version of itself without asking whether the map's
  archive has that model (0x4A7240; a name it has none of answers −1 from
  0x4A6D00), and the piece is then built with no model: nothing is drawn, and its
  box stands (0x45E3DC → 0x45E44E, 0x45E1BD). So it goes for every one of SNAKE's
  164 TREEP, DEMO2's 27, DEMO's 22 TREEPA and EASY's one TREEG, SNAKE being a
  campaign map (`frontend/detail-level.md` § On the shipped maps,
  `detail-level-trees.py`). At Medium and Low all of them are drawn.

  The core builds it as the exe has it: `swapTrees` in `lib/game/treeSwap.ts`,
  pinned by `unit/treeSwap.spec.ts` and `e2e/002/detail-level.spec.ts`.

  The patch is built, switched off: `treeModels` in `lib/game/patches.ts`.
  `[exe-fix]` A tree whose "H" version the archive has no model for stays the
  plain one the map placed, where it placed it.

- **A career's marker takes the next career's pigs.** In a game of one, the
  loader moves the player's pigs onto markers of their careers
  ([map-records.md](map-records.md)). A heavy's, an engineer's, a spy's or a
  medic's marker is keyed by its career's top class — PYROTECH 3, SABOTEUR 7,
  SPY 10, SURGEON 13 — and asks for three ranks from the key, stepping UP with
  `inc edi` (0x4A65DD; `turns/notes.md` § Who acts FIRST). So an HV_ME asks
  for a PYROTECH, then a COMMANDO or a SAPPER, and never for a GUNNER or a
  BOMBARDIER, who reaches it only as a pig left over; an ME_ME asks for a
  SURGEON or a HERO, never for an ORDERLY or a MEDIC. The code is written to
  match a career: each key is a career's top class, and the order table
  beside it lists every career top first, `13 12 11, 10 9 8, 3 2 1, 7 6 5`
  (0x4D9648) — the walk a step DOWN takes. TRENCH's squad markers, an HV_ME
  and an ME_ME among three GR_ME, show it (`e2e/002/career-markers.spec.ts`).

  The core builds it as the exe has it: `careerMarkers` in
  `lib/game/careerMarkers.ts`, pinned by `unit/careerMarkers.spec.ts` and
  `e2e/002/career-markers.spec.ts`.

  The patch is built, switched off: `careerRanks` in `lib/game/patches.ts`.
  `[exe-fix]` A career marker asks for its key and the two ranks below it,
  the career's own three top first.

- **Team Lard's pigs show as brown blips.** The library's blip colours
  (dll 0x1002BE70) have six entries, one a skin, and skin 6 reads the next
  row, dll 0x1002BEB8 = (60, 50, 40), the board's ground palette
  (`frontend/mardy-pigs.md` § What Team Lard looks and sounds like,
  `scanner/blips.md`, read at dll 0x100049BC). The exe's own copy of the
  table, which colours the targeting view's crosses (0x440BD8..0x440C01), runs
  past its end the same way, into the words at 0x4C2E9C, and gives skin 6 a
  blue (0, 39, 211) ([weapons/target-crosses.md](weapons/target-crosses.md)).

  The core builds both: the brown is `blipColour` in `lib/game/scanner.ts`,
  pinned by `unit/scanner.spec.ts`, and the blue `crossColour` in
  `lib/game/targetCross.ts`, pinned by `unit/targetCross.spec.ts` and
  `e2e/002/target-crosses.spec.ts`. No patch is written for the blue.

  The patch is built, switched off: `lardBlip` in `lib/game/patches.ts`.
  `[exe-fix]` A skin-6 blip takes Team Lard's own colour, the one the exe's
  team colour table gives nation 6 (0x4CF1E0, `TEAM_COLOURS` in
  `lib/game/nations.ts`).

- **The snow and rain jump when the camera turns through a zero.** The field
  is dragged by the camera's turn since the last picture, the far layer by
  the whole of it and the near by an eighth ([sky.md](sky.md)). The turn is
  taken as two 16-bit subtractions of angles kept in 0..0xFFF (0x44F9C3 the
  pitch, 0x44F9CA the yaw) and never wrapped to half a turn, so a heading
  from 0x002 to 0xFFE is −4092 instead of 4: the far layers leave the screen
  and come back one screen a picture, six or seven pictures later, about a
  quarter of a second; the pitch passing level does the same
  (`sky/snow-rain.md` § The turn term at the seam). The arithmetic is written
  to move the field with a small turn; the missing wrap is the mistake.

  The core builds it as the exe has it: `turnDeltas` in
  `renderer/src/three/weatherField.ts`, pinned by `unit/weather.spec.ts`.

  The patch is built, switched off: `weatherSeam` in `lib/game/patches.ts`.
  `[exe-fix]` The turn is taken the short way round, within half a turn.

- **A bird's wings beat with one frame of three.** The bird steps its kind
  through BYRD21, BYRD2, BYRD22 and BYRD2 as its wing count reaches 3, 6, 9
  and 12, and the draw shows a second model for 0x4B and 0x4D only, the
  object's own for anything else (0x45E1A8..0x45E1BA); the constructor loads
  BYRD21 as a bird's second model and nothing loads BYRD22 (0x45E477), so its
  three frames draw as BYRD2 (`objects/animals.md` § The bird). BYRD22 is in
  51 of the 61 archives.

  The core builds it as the exe has it: `drawnModel` in `lib/game/animals.ts`,
  pinned by `unit/animals.spec.ts`.

  The patch is built, switched off: `birdWings` in `lib/game/patches.ts`.
  `[exe-fix]` The 0x4C frames draw BYRD22, where the map's archive has it.

- **A computer pig with 16 GUIDED MISSILE never fires it under 44.6°.** The
  computer prices and aims 16 as a straight gun, its pitch `[ai+0x114]` the
  line to the target (0x4157A3..0x4157F3), and raises that pitch to 0x200 for
  28 MORTAR only (0x4457A1..0x4457B4, 0x446F48..0x446F5C). `Pig::ChangeAimAngle`
  floors 16's drawn aim at the same 0x200 (0x46A877). Under about 44.6°
  (a pitch under 0x1FB) the fire's pitch step never comes within its window
  of 5 (0x448DBA), presses an aim key on every frame instead, and the turn
  ends on its clock with the missile unfired; the pig stands with the
  launcher at 45° and can do the same the next turn (`ai/guided-missile-aim.md`;
  #684). The code is written to fire the shot it solved; the missing raise is
  the mistake.

  The core builds it as the exe has it: the brain's pitch in
  `lib/game/grunt.ts`, the fire in `lib/game/fireStep.ts` and the floor in
  `lib/game/aim.ts`, pinned by `unit/computerGuided.spec.ts`.

  The patch is built, switched off: `guidedPitch` in `lib/game/patches.ts`,
  its code `lib/game/guidedPatch.ts`. `[exe-fix]` 16's pitch is raised to the
  floor 0x200 (0x46A87C), as 28's is, so the fire finds the aim within 5
  (0x448DBA) and presses at 45°. The values a fix works with: the floor 0x200
  (0x46A87C), the window 5 (0x448DBA), the aim key's band 0x10 (0x448D99).

- **A computer gunner in a PILLBOX does not fire at a target that is more than
  45° below his barrel when he aims.** The computer solves the pillbox's guns
  along the line from the barrel's hinge, once, before the pillbox turns; it
  cuts the pitch at the barrel's ceiling 0x200 in three places (0x446F2F,
  0x4470E7, 0x4457BB) and at its floor nowhere, while the barrel stops at −0x200
  (0x440225..0x440239). A pitch under −0x205, the error's push counted, is never
  within the fire's window of 5 (0x448DBA): it aims down on every step, the
  barrel's motor runs, no round of that shot leaves, and the turn ends on its
  clock (`ai/mount-pitch.md` § When it is never met; #859). The code is written
  to fire the shot it solved; the missing floor is the mistake.

  The ceiling is not always held either. Two ways go past all of the error
  step's cuts: the light branch's draw with no error (0x44706F), and the
  campaign's second lap, where the aim takes no error (0x446DFD). A pitch over
  0x205 is then never met in the same way: a PILLBOX's gun shot at a target more
  than 45° above the hinge, on either; and a BIG_GUN's lob, on the second lap,
  when its search ends over 0x205.

  The hinge is 320 toward where the pillbox faces, so which targets are too low
  goes by its heading at that moment. At each of the nine pillboxes a computer pig
  starts in there are places low enough, close against the wall, on level ground
  too: the hinge is 320 over the pillbox's ground and a pig's body 160. At every
  one of them the pig's box overlaps the pillbox's: by 16 or more at SNAKE's, by
  52 or more at the others. SNAKE's alone shows on the note's 64-unit grid, one
  point, 64 and 512 from the centre: there the pitch is −0x208 with the pillbox
  facing it, which its PYROTECHNIC's push of 0 or 2 leaves 6 to 10 under
  the stop; −0x206 at 2° to 3° off, fired on the push up alone; and −0x1FC from
  the stored heading, 7° off, from which he fires
  (`ai/mount-pitch.md` § On the shipped maps).

  The core builds it as the exe has it: the brain's pitch in
  `lib/game/grunt.ts` and the fire in `lib/game/fireStep.ts`, pinned by
  `unit/computerPillbox.spec.ts`.

  The patch is built, switched off: `pillboxPitch` in `lib/game/patches.ts`,
  its code `lib/game/pillboxPatch.ts`. `[exe-fix]` The pitch is raised to the
  barrel's floor −0x200, so the fire finds the barrel within 5 and presses at
  45° down. It covers the floor alone: a pitch the exe leaves over the ceiling
  stays there with the patch on. The values a fix works with: the floor −0x200
  (0x440225), the window 5 (0x448DBA), the aim key's band 0x10 (0x448D99).

- **A network machine that missed a flush plays stale records.** When a
  turn of this machine's ends, the flush sends what is held and puts both the
  count and the slot index back to 0, while the records' numbers run on
  (0x461195; `frontend/network-battle-sync.md`). A receiver that missed that
  message reckons the next block's start from the newest's slot and its
  number (0x461544), and with the slots restarted it lands on records of the
  turn before. The core restarts the slot (`flushRecords` in
  `lib/game/network/records.ts`), pinned by `unit/networkRecords.spec.ts`.
  `[exe-fix]` The patch `flushSlot` keeps the slot index across the flush, so
  the slots go on with the numbers.

- **A network battle leaves VOICES off in armies it should not touch.** The
  battle's start turns the voices off in the sound engine only (0x430810), and
  on the way back to the menus each machine takes its own
  army back as the launch kept it (0x4271D6..0x427203). But the battle's end
  has by then written the engine's sound over the first player's army and its
  kept copy alike (0x430A40..0x430AB6), so that one player gets VOICES off
  back, and that army's battles are mute until VOLUME CONTROL switches them on
  or another army is loaded. And on every machine the engine itself stays off
  until the next battle or a step of VOLUME CONTROL's VOICES row, so a new team
  made before that takes VOICES off from it (0x48230A..0x48230D).
  Source: `army/header-fields.md` § In a network game; #761. Built as the exe
  has it: `endBattleSound` and `takeEngineSound` in `audio/armySound.ts`,
  pinned by `unit/armySound.spec.ts` and `e2e/001/network.spec.ts`. No patch is
  written.

- **The leaver's line draws a random number on one machine only.** 0x4616B0
  draws `rand() % 13` for the line first of all (0x4616C0), on the machine
  that handles the leaver, before it knows whether there is anything to say;
  every later draw of the shared sequence then parts between the machines.
  The core draws from the battle's one sequence
  (`lib/game/battle/departure.ts`), pinned by
  `unit/networkDeparture.spec.ts`. `[exe-fix]` The patch `departureDraw`
  takes the line from a sequence of its own, seeded from the battle's seed,
  so the shared one is left alone.

- **The game closes when a computer pig thinks again with nobody to
  target.** The turn's think tests its target before it reads it (0x4418C9);
  the re-think 0x444740 does not. When it starts with the target 0 and the
  picker finds nobody, its empty list reads the target's state through 0
  (0x44477C). Nothing in the exe catches the fault, so the picture stops and
  the program ends, with no menu and no message of the game's
  (`ai/rethink-no-target.md`, `library/exception-filter.md` § What the player
  sees; #822).

  The re-thinks that can start with no target, each at the same place in the
  brain (`lib/game/grunt.ts`):
  - after a heal by hand (0x446C44, 0x446C54);
  - in a PILLBOX just entered (0x445037, 0x445047);
  - at a crate just reached (0x44544B, 0x445489);
  - the give-up's way out of a mount with a slot of 19..34 left (0x44A023,
    0x44A06F, 0x44A086);
  - the give-up's last list, on the head of the enemy list (0x44A0AF,
    0x44A0B5).

  The one after laying a charge (0x44629D, 0x4462AD) takes the head too, but
  of a list that holds the enemy the charge was for.

  A corpse still lying counts as somebody; a pig in hiding or off the map
  does not (0x44A7FB..0x44A82C). A think on no target never faults: the turn
  is skipped (0x441914).

  The core builds the defect: the brain answers `exeFault`
  (`lib/game/exeFault.ts`), the battle says `exeFaulted` and stands still, and
  the app writes one line with the address to its session log and quits
  (`ui/battle/exeFault.ts`). Pinned by `unit/grunt.spec.ts`,
  `unit/exeFault.spec.ts` and `e2e/002/exe-fault.spec.ts`. A network game has
  no computer side, so it cannot come there.

  `[exe-fix]` The patch `rethinkTarget` puts the think's test into the
  re-think: with nobody to target the pig gives its turn up as on any other
  empty list (0x4447CE), and presses SKIP TURN.
- **A dead pig still on a building's list gets up when the building breaks**, and
  dies again at the turn's end. The putter-out 0x46A5B0 writes state 0
  (0x46A5EB) without reading what the pig was in, and its two callers, a
  building's finish (0x43F69E) and a vehicle's (0x49A1CE), do not ask either. A
  pig is on the list of a mount it is not in through two more defects, both
  below: going from a building into a vehicle, and being hurt while it climbs in.
  In a network game a departed player's seated pig comes by the same road: the
  departure writes state 8 over it and leaves it listed (0x499170..0x499198).
  Source: `objects/dead-pig-put-out.md`; #845.

  The core builds the defect ([buildings.md](buildings.md) § A building breaks):
  `lib/game/revival.ts`, `lib/game/wreck.ts`, pinned by
  `unit/deadPutOut.spec.ts` and `e2e/002/dead-pig-put-out.spec.ts`.

  One end of it is left out: the exe can **stall**. When the pig the turn-end
  pass has just killed is got up by its own death's blast, mode 15 waits for a
  dead pig that is alive (0x49197C..0x4919B0), and nothing moves the battle on.
  Whether the exe ever gets there is a race that is not settled
  (`objects/dead-pig-put-out.md` § What is still open), so in the core the watch ends with the pig on its
  feet (`watchedDone` in `lib/game/battle/hurtWatch.ts`) and the turn is handed on.

  `[exe-fix]` The patch `deadPutOut` makes the putter-out pass over a pig in
  state 6, 7 or 8: a dead one stays dead, and a living one is put out as before.

## Defects built as the exe has them

- **In a game of more than one player the sergeant's praise does not take the
  turn's opening away.** His hint and his goad, a one-player game's, answer yes, and
  the acting pig then plays no opening (0x48FBC7). The praise raises the other byte,
  `[game+0x538]`, and answers with the one nobody raised, `[game+0x537]`
  (0x4982D2, 0x4982D9), so the pig's opening and a computer's sting play under his
  line. Source: `turns/sarge-turn-start.md`; #1571. Built as the exe has it:
  `remarkTakesOpening` in `lib/game/battle/handover.ts`, pinned by
  `unit/sargeOpening.spec.ts`. A patch would answer yes there too. None is written.
- **After a battle the menus play at eight tenths of the player's levels.** The
  front end's entry hands the sound engine the army's MASTER and SFX times
  EIGHT (0x426E62, 0x426E82), where VOLUME CONTROL and a battle's start hand it
  the same bytes times ten (0x42B43E, 0x42B4D4, 0x4307D6..0x4307FD). So the
  menus come back quieter than the knobs show, until a knob is stepped, which
  mends that knob alone, or the next battle starts. Source:
  `army/header-fields.md`; #805. Built as the exe has it: `reopenMenusSound` in
  `audio/armySound.ts`, `MENU_SCALE` in `lib/game/volumeControl.ts`, pinned by
  `unit/armySound.spec.ts`, `e2e/001/volume.spec.ts` and
  `e2e/001/saveArmy.spec.ts`. A patch would hand it the bytes times ten. None
  is written.
- **A new team made after a battle starts quieter than the last one.** It takes
  a tenth of what the engine stands at (0x42BC26 → 0x4822C6..0x482301), and
  after a battle that is the menus' eight tenths: with no knob stepped since,
  10 becomes 8, and after another battle and another new team 8 becomes 6. It
  is saved so, and its battles play at those levels. Loading an army does not
  read the engine, so a loaded one keeps its own. Source:
  `army/header-fields.md`; #805. Built as the exe has it: `takeEngineSound` in
  `audio/armySound.ts`, pinned by `unit/armySound.spec.ts`. The patch of the
  defect above mends this one too. None is written.
- **A battle's end drops the pause menu's half steps.** The pause menu moves
  MASTER and SFX by 5 out of 100, and the battle's end stores a tenth of them,
  the rest cut off (0x430A60..0x430AA7). So 85 comes back as 80, and a battle
  left at 5 comes back silent. Source: `army/header-fields.md`; #696. Built as
  the exe has it: `settingsOf` in `lib/game/volumeControl.ts`, pinned by
  `unit/armySound.spec.ts`. No patch is written.
- **MASTER moved on OPTIONS turns the front end's music up.** The step sets the
  music's level again, so that the piece playing follows the new MASTER, but
  at 100 (0x42B44F..0x42B451) where the piece's own level is 60 (0x426D43,
  0x427595). So Track02 jumps to full times MASTER, a step down included, and
  is back at 60 only when the keeper next plays it. Source: `anim/cd-music.md`
  § The level; #879. Built as the exe has it: `applyArmySound` in
  `audio/armySound.ts`, `MASTER_STEP_MUSIC` in `lib/game/volumeControl.ts`,
  pinned by `unit/musicLevel.spec.ts` R1 ([music.md](music.md)). A patch would
  set the piece's own 60. None is written.
- **A saved army's keys are lost once anything was rebound.** LOAD GAME makes
  the loaded team's keys and pad buttons the ones in force only while the
  rebound flag `[0x51AC54]` is clear (0x42C4E2); with it set the copy runs the
  other way, the keys in force over the team's. CONTROLLER SETUP raises the
  flag on a rebind and nothing in the exe ever clears it. So one key bound
  since the program started, and every army loaded after it plays, and is
  next saved, with the keys in force. Source: `frontend/control-bindings.md`;
  #696. Built as the exe has it: `loadBindings` in
  `lib/game/controlBindings.ts`, pinned by `unit/armySettings.spec.ts`. No
  patch is written.
- **The sergeant praises a side for the loss of its own pig.** The deaths at the
  death sites are counted by side, a foe's or an own, for the pig acting then, and
  the new-turn block clears them for the next side (0x48FDB0, 0x48FDB6). A turn
  missed skips the block (0x48F90A) and still gets its remark at the end. So when a
  side's pig is blown apart, crushed or drowned in the other side's turn, and the
  side's next pig dies of the poison as its turn comes, the first is still counted a
  foe: ahead on health, the side is praised for certain (0x4984C4; one player,
  0x4983D1), and behind it is not commiserated for certain (0x49855F). The other
  side's own loss counts as this one's the same way. Source:
  `turns/sarge-multiplayer.md` § The five counters; #919. Built as the exe has it:
  `sites` of `TurnTally` in `lib/game/sergeant.ts`, cleared by `newTurnBeat` in
  `lib/game/battle/turnPass.ts` alone, pinned by `unit/sargeCounts.spec.ts`
  ([sergeant-turn-end.md](sergeant-turn-end.md)). A patch would clear the two counts
  as a missed turn begins too, ahead of the poison's pass (0x48F91F). None is
  written.
- **HEALTH set for a skirmish reaches a loaded campaign.** FIELD CONDITIONS'
  HEALTH byte `[0x52077C]` is read on every way into a battle, a game of one
  included (0x430780, called at 0x47E298), so a campaign plays its pigs at half
  or double health. NEW GAME's SELECT TEAM puts it back to NORMAL (0x42CE5A);
  LOAD GAME has no such writer, so a loaded army plays on whatever the last
  skirmish set. Source: `frontend/custom-level-options.md`; #695. Built as the
  exe has it: `battleSetup` in `lib/game/battleSetup.ts` reads HEALTH for one
  side too, and `newGameFields` is the only writer; pinned by
  `unit/fieldConditions.spec.ts` R9
  ([field-conditions.md](field-conditions.md)). No patch is written.
- **After the second finish no mission of that army starts.** Winning FINAL
  on the second lap names the team PRYING PIGS on every entry to the squad
  (0x4270A2..0x4270E1), and the name compare that follows raises the film
  show's flag (0x4270E3, 0x42B346); with it up the host plays the show in
  place of every mission and opens the squad again (0x47E88B..0x47E89B), and
  the squad's entry raises it again. Source: `army/campaign-lap.md` § 5; #706.
  Built as the exe has it: `lapEntry` in `lib/game/campaignLap.ts` and the
  show of `lib/game/pryingPigs.ts`, pinned by `unit/campaignLap.spec.ts` R5.
  No patch is written.
- **The campaign's stop counts a reserve pig back from an earlier battle.**
  `Team::EndOfMission` counts the fallen over all eight slots by the order of
  death each keeps (0x4509D6..0x450A08, the count at 0x4509E5), and a pig that
  got up keeps its order until it fights again (0x4509F5); the debrief counts
  the empty slots among the first five (0x48486F..0x484897). So FINAL first
  won with two down and such a pig on the bench pays the debrief's
  all-through point and still stops the campaign at 26. Source:
  `army/campaign-lap.md` § 1; #706. Built as the exe has it: `endFallen` in
  `lib/game/missionStep.ts`, pinned by `unit/campaignLap.spec.ts` R6. No
  patch is written.
- **A level started after the campaign's stop ends the program.** The stop
  leaves the side count at 0. The level lists then light one level each, for
  the length of its file's path (0x4283C8..0x4283D5), the PLAYER screen treats
  the campaign's army as a new side (0x42D130..0x42D23E), and the load comes as
  far as the dashboard, which looks for the standing of at least two sides and
  reads the first of an empty list (0x45F25D..0x45F26A). Nothing catches the
  fault (`library/exception-filter.md`). Source: `army/campaign-lap.md` § 7;
  #1396. Built as the exe has it: `offered` in `lib/game/skirmishLevels.ts`,
  `lib/game/campaignStop.ts` and `LOAD_NO_SIDE` in `lib/game/exeFault.ts`, the
  app logging the line and quitting (`ui/stoppedLoad.ts`); pinned by
  `unit/campaignStop.spec.ts` and `unit/skirmishLevels.spec.ts`. No patch is
  written.
- **The newspaper's worst page starts its stories one short.** A win that
  counts four or five pigs lost adds 16 to the position mod 4 where the other
  pages add 1, 5, 9 and 13 (0x45C7FB; 0x45C74D, 0x45C77B, 0x45C7A6, 0x45C7D0).
  So it can print `text16`, a story of the three-lost page, and `text20` is
  never printed. Source: `pigmap/notes.md` § The variant; #887. Built as the
  exe has it: `lossPage` in `lib/game/newspaper.ts`, pinned by
  `unit/newspaper.spec.ts` R1. No patch is written.
- **The water stays green after a swamp map.** The grid's colour byte is
  written 0x1F only on a map with a tile of masked type 11 (dll 0x1000B3CB, its
  one writer) and nothing clears it, the DLL living until the program ends:
  every later map of the run draws green water (`water/drawing.md` § The swamp
  is green). `enterMap` in `lib/game/waterGrid.ts`, the run kept in
  `three/waterGrid.ts`; spec `unit/waterGrid.spec.ts` R4.
- **The water grid is drawn on every map after a watery one.** `[0x1004D634]`
  has one writer, which raises it on a map with art of kind 1 or 2
  (dll 0x100027C1): every later map builds and draws the grid, hidden under
  its ground where it has no water (`water/drawing.md` § The swamp is green).
  The same `enterMap`; spec `unit/waterGrid.spec.ts` R4.
- **A pig with no shore in reach takes its kind from the wrong tile.** The
  first test reads bit 5 of the tile at `(x & 0x3F) − ((z & 0x3F) << 6)`, the
  low six bits of the position, where the second reads the tile under the pig
  through `((x − 0x4000) >> 9) & 0x3F` (the first test 0x473170, in
  0x473152..0x47317E, against 0x4731B0..0x4731DB). So a pig stuck in open water dies the land death,
  boots and crates included, unless that unrelated tile is water. Source:
  `damage/remains.md` § The drowning with no way out, `water/notes.md` § Out
  of the water; #548. Built as the exe has it: `noShoreKind` in
  `lib/game/noShore.ts`, pinned by `unit/noShore.spec.ts`. The value a patch
  would take: the tile under the pig, `((x + 0x4000) >> 9) & 0x3F` and the
  same for z, in the first test too. No patch is written.

- **The scorer's probe always reads one tile.**
  - The probe 0x447110 reads map tile (32,32) whatever it is asked. All
    three callers (0x4424B5, 0x442B72, 0x4479E0) hand it a tile index, which
    it converts again.
  - That tile is water, lava, a wall or a mine on 20 of the 61 maps: ARTGUN,
    BOOM, DBOWL, DEMO, DEMO2, DEVI, FJORDS, GENDESRT, HELL2, ICEFLOW, ISLAND,
    KEEP, LAKE, LECPROD, LUNAR1, MEDIX, ROAD, SEPIA1, SUPLINE, TESTER (file
    row 31, col 32; on BOOM and LECPROD until the map's mine on it goes off).
    On those 20 this gives the skills 20..22, 27..44 and 47..49 +2100 at
    any target on its feet that is not a COMMANDO or a hero (0x447940,
    asked at 0x442BA1..0x442BC2), and MADNESS +350 at any target not
    already mad, wherever it stands.
  - From inside a building the shot arm moves a big gun's aim 512 against
    the probe's ray (0x445AE7..0x445B4F). So on those 20 maps a shell is
    aimed at the target's z − 512.
  - Kind 0x2000 prices the charges 35..38 off the head's probe too:
    +1500 × (5 − step) when it finds (0x443769..0x44378E), so +7500 to each
    charge on those 20 maps, whatever the target. A patch of the probe
    changes their price as well.
  - Source: `ai/scorer.md` § The probe 0x447110 reads the map's centre,
    `ai/inside.md` item 8, `ai/scorer-kind-2000.md` § Case 1
    (senyaak/pigs-disasm#229, #281, #304); #441, #456, #564. Built in the
    price of a shot: `centre` in `lib/game/battle/machineFacts.ts`, read by
    `lib/game/shotPrice.ts` ([computer-plan.md](computer-plan.md)), and in
    the price of a charge: `CHARGE_PROBE` in `lib/game/specialPrice.ts`. The
    aim's half, the shell one tile off the target, is not built yet
    (senyaak/pigs-of-worldwar#905).
- **The 50/57 spot search gives a big gun the crate's price.** A BIG_GUN
  found after a crate overwrites the crate's point but skips its own 4000
  (0x443D1F..0x443DA3), so the plan carries the crate's price aimed at the
  gun. Source: senyaak/pigs-disasm#286; #441. Built as the exe has it in
  `lib/game/specialPrice.ts` (#567).
- **The blow's hazard step never runs.** 0x447A3E writes 1, and 0x444D70
  takes the 768 step only on 2. Source: senyaak/pigs-disasm#303; #441. The
  price's own term, +800 or +2100, dropped when that point is out of bounds,
  is built as the exe has it in `lib/game/blowPrice.ts` (#565).
- **The re-think after a long move calls a picker that answers nothing.**
  A computer pig carried 5120 or more since its count last started has its
  re-think call the target picker (0x444632), but the picker leaves at once
  while its byte `[ai+0x110]` is clear (0x448F79..0x448F8B), and the
  re-think clears it first (0x444716) and sets it again only after the call
  (0x4446E0). So the pig goes on with the target it had, whoever that pig
  now is. No patch is written: the call hands the picker the old target, not
  the computer's own pig (0x44462A), so the fix is not obvious. Source:
  `ai/rethink-long-move.md` (senyaak/pigs-disasm#265); #530, #961. Built as
  the exe has it: the brain keeps the target through the re-think, hidden, a
  friend or dead alike (`lib/game/grunt.ts`, `lib/game/walkMemory.ts`;
  [computer-target.md](computer-target.md) § The give-up).
- **The heavy family's aim after its walk never runs.** A GUNNER, BOMBARDIER
  or PYROTECH on foot in a game of one player whose aim found no solution,
  and that has not walked for this plan, sets the aimed byte `[ai+0x111]`
  (0x445D0A) and calls the walk once (0x445D28). On the next step that byte
  skips the aim (0x445BE5) while `[ai+0x480]` still holds the failed answer,
  so the arm answers −2 (0x445C8F..0x445C9A): the walk is one frame of its
  keys and the shot is dropped, never aimed from where the walk was going.
  Source: `ai/shot-arm.md` § The heavy family's second try
  (senyaak/pigs-disasm#278); #635. Built as the exe has it: `afterFailedAim`
  in `lib/game/heavyFamily.ts` and the arm in `lib/game/grunt.ts`, the walk
  one frame long (`frames` of the walk order, `lib/game/orders.ts`), pinned
  by `unit/grunt.spec.ts` (#635 R1) and `unit/actuator.spec.ts`. No patch is
  written.
- **The shot arm's close-lob test changes nothing.** The arm computes
  `close` — the target under 0x1000 away, a lobbed skill, the heavy family,
  not in a building (0x445C47..0x445C78) — but reads it only after an aim
  that answered 0, and then `[ai+0x111]` is always set, so the path reaches
  the fire as it would without it (0x445C84 → 0x445CEE → 0x445CFA →
  0x445C8F). Source: `ai/shot-arm.md` § The heavy family's second try; #635.
  Built as the exe has it: the remake computes no `close`. No patch is
  written.
- **The medicine ball for a friend is priced and aimed with the shot's side
  sense.** The heal's price counts the pigs round the friend by the routine a
  shot uses, and hands it the shot's side (0x442E69, 0x447640). So the throw is
  worth 1000 more for every enemy within 1536 of the friend and 1000 less for
  every pig of the medic's own, and the ball is lobbed at the middle of the
  friend and those enemies (0x4478E0..0x447914, 0x445A00..0x445A57), whom its
  burst heals with it. The routine's other side, which it never passes here,
  counts and sums the medic's own pigs (0x4477EF..0x447815). Source:
  `ai/shot-arm.md` § 33 MEDICINE BALL (senyaak/pigs-disasm#372); #441, #830.
  Built as the exe has it: `priceHeal` and `healPoint` in
  `lib/game/healPrice.ts`, pinned by `unit/healPrice.spec.ts` and
  `unit/grunt.spec.ts`. No patch is written.
- **A computer's blow from a vehicle holds its turn, nearly always for good.**
  The skill it presses, 0x43, is past the fire routine's switch and past the
  skill records (0x493E8B, 0x4D87F0), so nothing is fired and the press leaves
  the press flag up, `[game+0x45D]`: every step presses again (0x493B57) and the
  clock's run-out counts the flag as busy (0x490137). The player's way out is
  the pause. The exception, very rare: a wait for everything to be still, opened
  by what the hull has just knocked loose, lowers the flag as it ends, and the
  turn passes (0x494729, 0x49455D, 0x4947DD). A hold takes an enemy on the downhill
  nose end of the roof of a leaning hull ([computer-plan.md](computer-plan.md) §
  The blow from a vehicle). Source: `ai/vehicle-blow.md`; #838. Built as the exe
  has it: `lib/game/battle/vehicleBlow.ts`, pinned by
  `unit/vehicleBlow.spec.ts`. No patch is written.
- **Possibly: plan kind 0x200 compares raw health with points**
  (0x443589..0x4435BA). Source: senyaak/pigs-disasm#303; #441. Built as the
  exe has it in `lib/game/vehiclePrice.ts` (#566).
- **Possibly: a free, loaded BIG_GUN is priced about 33000 with no distance
  cap**, so it outprices every other plan anywhere on the map: its rounds'
  damage is added whole, and the distance costs 5 per 512 at most
  (0x44308B..0x443104, 0x443277..0x443297). Source: `ai/scorer-arms.md`
  § What the player sees; #566. Built as the exe has it in
  `lib/game/buildingPrice.ts`.
- **Possibly: CREDITS draws 18 of its 75 name and role pairs.** Kind 16's
  row arm prints as many rows as record 45's item count, 18
  (`[0x4C0EE8 + 4·45]`, 0x4C0F9C; the loop 0x427B4C..0x427B8B), the same
  number that gives the record 18 generic item strings it never prints. The
  pairs it reads run on to fetext 652 with nothing else reading them, the
  cut falls inside a section (539/540 continue it), and the scroll's lap is
  sized for about 130 rows (1000 → −9440, 0x424AD8), so after the 18th row
  the screen stands bare for 80 s. Source: `frontend/credits.md` § Still
  open; #101. Built as the exe has it: `CREDIT_ROWS` in
  `lib/game/credits.ts`.
- **A late-drop computer never lays its hands on a friend.** The late drop
  lists 52 HEALING HANDS for a friend and aims it on the grenade's row
  (0x445724..0x445731), but the fire's pitch step (0x448D3D..0x448DD7) waits
  for the pig's aim to reach the lob's pitch, and 52, whose record's `+0x15`
  is 0, has its aim put back to 0 at its draw's end and by every change
  (0x46E7E0..0x46E7EE, 0x46A940..0x46A942). So the pig stands with 52 in
  hand, the aim-up key pressed, until the turn ends: no gesture and no heal.
  Source: `ai/late-drop.md` § The fire's pitch step (senyaak/pigs-disasm#905);
  #611. Built as the exe has it: the brain hands the fire the throw's aim
  (`lib/game/grunt.ts`), the fire waits on the pitch (`lib/game/fireStep.ts`)
  and the sights hold the aim at 0 (`lib/game/sights.ts`), pinned by
  `unit/computerFire.spec.ts` and `unit/aimless.spec.ts`. No patch is
  written.
- **A computer's charge pushed below 0 by its aim error comes back full**:
  the clamp at 0x446EC9 is unsigned. Source: PR #459.
- **Possibly: the ground walk misses ground a segment dips under between two
  cell edges.** 0x40B980 looks at the ground only where the segment crosses a
  512 cell's edge and at its end; a dart's frame or a blast's sight line that
  is above the ground at both, under a crest between them, is not stopped
  (`movement/heightfield-segment.md` § The walk's numbers,
  `movement/heightfield-segment.py` A). Built as the exe has it in
  `lib/game/groundSegment.ts`. Source: PR #984.
- **A ball cuts a blast's sight line by a table root.** The sphere's slot
  0x408FC0 makes the line's direction unit with the inverse root 0x417E90,
  which is off its table with no correction step, so the direction is off
  unit by −0.00185..+0.00192, set by the line's length alone, and the
  centre's offset from the line keeps a sliver along it. A grenade lying
  across a blast's line is blind at its centre, and farther along the line
  either shrinks to a ring and then to nothing (past about 750 at the worst
  lengths) or swells up to an eighth past its rim. Source:
  `movement/sphere-point.md` § The defect, number for number
  (senyaak/pigs-disasm#874); #553. Built as the exe has it in
  `lib/game/spherePoint.ts`, pinned by `unit/spherePoint.spec.ts`. The
  values a patch would take: the direction made exactly unit, or the
  centre's distance from the line taken as the length of the offset itself
  (0x40921E..0x409600). No patch is written.
- **Possibly: a blast never meets a gun's round or a dart.** The blast's
  sweep is written to reach every body in its radius that does not carry the
  blast-proof bit 1 of `[body+0x44]` (0x406A44, 0x40A11B), and the rounds
  (kinds 12..19, 44) and the darts (36, 54) do not carry it
  (0x4322D3..0x432307); its candidate builder even widens the reach for their
  disabled shape (0x406979). The null point's pair test 0x4087B0 meets a
  point within the radius when it is handed no move (0x408BC8), and the
  sphere's own test meets a flame on the same sweep; but the blast hands it
  a move of length zero, which goes down the swept arm, where both roots are
  0 and the strict bound `root < a` fails (0x408AF7). Nothing in the code
  says the rounds were meant to stay out, so the zero-length move meeting
  the strict bound reads as the mistake. Source:
  `weapons/fire/blast-push-projectile.md` § A gun's round, a dart and a
  flame (senyaak/pigs-disasm#358); #626. Built as the exe has it:
  `shoveRound` in `lib/game/shellShove.ts` never pushes one,
  pinned by `unit/shellShove.spec.ts` ([weapons/shell-contacts.md](weapons/shell-contacts.md)).
  The value a patch would take: a hit when the move has length zero and the
  point lies strictly within the radius, as 0x408BD8 has it. No patch is
  written.
- **A dart sinking more than 32769 under the map is put at the top of the
  world**: the 16-bit height clamp at 0x435F6A. Source: #256.
- **Possibly: the acting pig flown more than 32767 high is put under the
  map.** The air's hold on its height compares a 16-bit word (0x46D638,
  0x46D67C), so a body over 32767 reads low and is put at −14968, and the arm
  that puts it at 32734 is met by 32767 alone (`terrain/boundary.md`). Built
  as the exe has it: `heightHold` in `lib/game/locomotion.ts` (#209).
- **A leaning hull's step goes through its 3×3 transposed** (0x49BB76,
  0x4182A0). That is right only for a pure yaw. Source: PR #460,
  senyaak/pigs-disasm#310.
- **The corner table does not advance at the map's edge**: in 0x40E6D0, a
  corner outside −16384..16383 skips `add esi,0xc` (0x40E85A), so it and every
  corner after it are never asked. Built as the exe has it: `groundBox` in
  `lib/game/boxGround.ts`, pinned by `unit/lobMapEdge.spec.ts` and, for a pig in the
  air, `unit/pigGround.spec.ts` (#798). Source: senyaak/pigs-disasm#251.
- **A pig that lands on the very end of a deck can be put under it, and hops out.** The
  contacts of a frame are kept as a stack (0x409D24..0x409D37) and the ground's is the last one put on
  it (0x4076C5), so it is the first one answered. A pig on the deck's end with a corner
  in the bank and its middle over the gap stops by the ground's contact, and is put on the
  ground under its middle, with no look at the deck (0x4709BF); the deck's contact then
  finds it landed. Not in a jump's first frames: at a count of 2 or less the ground lands
  nobody (0x4770E4), and the deck's contact puts the pig on the deck. Source:
  `movement/landing.md` § A top and the ground in one frame.
  It does not stay there when the deck is more than 32 into its box: `Pig::Land` ends in
  0x47D800 (0x470B20), which hops it out of the deck, away from the deck's middle, with a
  squeal (0x47DA73, 0x47DDBC, 0x47DDE3); a thrown pig that settled there gets the same
  from the turn's end (0x49530B, 0x4953D5; `turns/drop-and-shove.md`).
  The landing is built as the exe has it: `touchDown` in `lib/game/locomotion.ts`, pinned
  by `unit/pigGround.spec.ts`, and the hop too: `lib/game/battle/dropAndShove.ts`.
  `[measured]` 5,365 of 524,784 jumps tried on the bridges of the 22 shipped maps that
  have one are put under the deck; in 3,765 of them the hop follows. The change a patch
  would make: answer the object first, so that the pig stays on the deck, neither put
  under it nor hopped out. No patch is written.
- **A pig dead in the middle of a tall thing holds the turn's end for ever.** The hop out
  of a thing goes along the line from its middle to the pig's (0x47DDA7, 0x47DDBC). With
  the two on the same whole x and z and the thing's middle over the pig's, that is straight
  down. On level, dry, free ground the pig comes back to the spot it left (0x4711D8,
  0x4715A0), with the friction and restitution it had (0x46FF4C..0x46FF8A), and nothing
  counts the throws, so the wait begins again each time (0x495329..0x49533D). It takes a
  drum, a building, a prop more than 320 high, or a promotion point and a computer's pig
  with fifteen skills. A thing whose middle is under the pig's holds it too when a side is
  nearer to the pig's middle than the top all the way up: thrown straight up, the pig meets
  the side alone, which stops nobody (0x402610, 0x479AD0), and falls back. BUTE's `MOONS`,
  record 73, is one. Source: `turns/shove-out.md` § Dead in the middle; #1811. No shipped
  map puts a pig so. Built as the exe has it: `lib/game/battle/dropAndShove.ts`, pinned by
  `unit/deadMiddle.spec.ts` ([turns.md](turns.md)). A patch would send the pig off
  sideways. No patch is written.
- **Nothing bounds the wait that drops and shoves pigs.** A pig moved starts the wait's
  quiet again (0x49530B → 0x495329, 0x4953D5), and 0x47D800 counts nothing, so a pig that
  comes down where it has to be moved again holds the turn's end for as long as it does
  ([turns.md](turns.md); `turns/drop-and-shove.md` § What is still open). Built as read,
  with no bound of ours: `lib/game/battle/dropAndShove.ts`.
  `[measured]` In the core, on the 55 shipped maps with a ground of their own, eight pigs
  a turn: of 2,200 turn ends after throws from free ground beside the objects none went on
  for ever, though in a bridge of ONEWAY two pigs were hopped about for three minutes;
  of 450 with every pig put on a knife-edge peak one did, two crests of DBOWL
  by (10736, 9207) handing the pig to each other; of 825 with pigs also put at random deep
  inside the objects 57 did, most in the middle of a tree, which sends the pig straight up
  to come straight down. Whether the exe's own fall comes back to the same spot was not
  measured.
- **The effect after a swamp death can start on another's particles.** The death's
  thrower of streamers, effect 0x03, leaves its slot marked (0x48838B), and the next
  Init in that slot reads the mark (0x488104) before it writes it (0x48816C), and so does
  not reset its particles: it can linger unseen, show nothing, or show what an older
  effect left and end early. Source: `effects/pool.md` § `[+0xA0]`; #807. Built as the exe
  has it: `arrayIn` in `lib/game/effectList.ts`, pinned by `unit/effectLeftovers.spec.ts`
  ([effect-memory.md](effect-memory.md)). A patch would reset them every time. No patch is
  written.
- **A full particle memory costs an old effect and the new one alike.** The oldest effect is
  stripped to make room, and the room is not looked at: the search goes on from where it
  stood and fails, four times over, on the same effect (0x486A18..0x486A3A). In two cases
  the exe reads or writes through a null pointer after it: an effect stripped by a child of
  its own (0x48A6AB..0x48A6AE), and a charge's fuse with no place for its records
  (0x48B880). Source: `effects/memory.md` § When the arena is full; #807. Built as the exe
  has it, but for those two: `ask` in `lib/game/effectMemory.ts`, pinned by
  `unit/effectMemory.spec.ts` ([effect-memory.md](effect-memory.md)). A patch would look
  again from the start. No patch is written.
- **An effect destroyed by its own child leaves a wrong picture, or a crash.** A
  full pool gives a new effect the slot of the oldest, also when that one is the
  parent just building it (0x4874F0). The child then reads its numbers through the
  parent's slot, its own by now, from ahead of the parameter table: a ring that never
  fades, huge grey glows, a huge flash, or nothing; and a target marker with five
  slots or fewer open to it reads through a null pointer and ends the game
  (0x48857D). Source: `effects/self-destroy.md`; #807. The core loses the parent's
  later stages and builds the child from those numbers as the exe does
  (`lib/game/rowMinusOne.ts`, pinned by `unit/rowMinusOne.spec.ts`;
  [effect-pool.md](effect-pool.md)), and the marker goes on with the rings there is
  room for, a `[gap]`
  ([#1709](https://github.com/senyaak/pigs-of-worldwar/issues/1709)). A patch would keep
  the parent's row for its child. No patch is written.
- **A ring is not seen from above.** A shockwave is drawn as a flat band whose corners are
  laid the other way round from the ground shadow's (0x48A296..0x48A37D against
  0x44EF7E..0x44F05B), and the library drops every triangle whose corners turn
  counter-clockwise on the screen (`_d3d.dll` 0x10006404). So the rings of a blow, a blast,
  a heal and a landing show their undersides alone, to an eye below them, and from above
  only the sword's second does, once its radius has gone under its width. Source:
  `effects/ring.md` § Only one side of it is drawn; #1731. Built as the exe has it:
  `ringLight` and `buildRing` in `three/ringMesh.ts`, pinned by `unit/ringMesh.spec.ts` and
  `e2e/002/ring-side.spec.ts` ([effects.md](effects.md)). A patch would draw both sides. No
  patch is written.
- **A round's puff opens past what it hit.** The step carries a gun's round or a dart its
  whole frame, 299 long, before its contact is answered, and nothing puts a point back
  to where it touched (`movement/sweep-point-mover.md` § How the fine walk steps it). Its
  destructor then reads that place (0x432862..0x4328A8). So the ring stands up to 299
  further on: behind the pig it hit, or under the ground. Source:
  `weapons/fire/blast-push-projectile.md` § When it runs; #1017. Built as the exe has it:
  `leftAt` in `lib/game/roundFlight.ts`, pinned by `unit/roundPuff.spec.ts`
  ([effects.md](effects.md)). A patch would put it where the round touched. No patch is
  written.
- **A young ring's colour wraps past 255.** A ring's colour is divided by its age, so its
  first frames ask for thousands, and the library packs the three figures with no mask and
  no clamp (`_d3d.dll` 0x10003E9D..0x10003EB6): the low byte of each is drawn and the rest
  goes into the channel above. So a ring's first colours jump about where a flash was
  written. Source: `effects/ring.md` § Over 255 a channel wraps; #1731. Built as the exe has
  it: `ringColour` in `lib/game/effects.ts`, pinned by `unit/effects.spec.ts`
  ([effects.md](effects.md)). A patch would hold each figure at 255. No patch is written.
- **A missile's trail is born on a stale rotate byte.** 0x487620 takes the
  effect's first position (0x48A3D0 at 0x487756) before it writes the rotate
  byte `[+0xD0]` (0x4878DB), and neither the allocator 0x4874F0 nor the
  destructor 0x487340 clears it, so the 0x14 that 0x4367AD hangs 200 behind
  the 15 ROCKET, the 16 GUIDED and the 34 HOMING MISSILE is first placed by
  the slot's last effect's byte: in a fresh slot, 200 straight below the
  missile, where its first puff goes (`weapons/fire/rocket-trail.md`). The
  core builds it so, in a fresh slot every time, since the remake's slots do
  not hand the byte on yet (`lib/game/trailHang.ts`,
  `unit/projectileEffects.spec.ts`; [weapons/trails.md](weapons/trails.md)). The reused slot's case — the first
  puff turned behind the missile when the slot's last effect left a byte of
  1 — is left to what else a slot hands on,
  [#763](https://github.com/senyaak/pigs-of-worldwar/issues/763). So is the
  other way round for the jetpack's exhaust 0x21 and 0x22, whose own byte is 0:
  in a slot whose last effect left a 1 their first position, 150 below and 100
  behind the pack, is taken turned with the pack's matrix (0x48A428..0x48A488).
  No patch is written.
- **A grenade's click counter starts on whatever its heap block held.** The
  bounce click's gate `[proj+0xC8]` is counted and zeroed
  (0x435F39, 0x43815E, 0x4383DA) but written by nothing in the projectile's
  construction: not the constructor 0x431F00..0x43258D, not its base
  0x45DE90..0x45E02E nor the base's calls 0x4A7DB0 and 0x45E3A0, and `new`
  stores nothing into a block (`ai/walk-state.md`). So whether a grenade's
  first bounce in its first four frames clicks is the heap's. The core
  starts it at 0, a fresh block's value, since the remake keeps no heap
  (`lob` in `lib/game/grenade.ts`, pinned by `unit/lobClick.spec.ts`;
  [moment-sounds.md](moment-sounds.md)). Source: `anim/moment-sounds.md`
  § The grenade's bounce. No patch is written.
- **A pig that goes from a building into a vehicle through 60 stays on the
  building's occupant list.** 0x43F880 is not called, so the building still
  counts the pig and stays its side's. A full building stays full, and
  breaking the building later puts the pig out of the vehicle, out of
  another building, or with a hop where it stands (0x43F68F → 0x46A5B0), a dead
  one too (the patch `deadPutOut`, above). A pig listed there and climbing back
  in is listed twice (0x43F7F0). As placed, no vehicle stands within 1024 of any
  building on the 61 POGs; a driver can bring one up. Source: `objects/building-to-vehicle.md`
  (senyaak/pigs-disasm#304, #305); #438. Built as the exe has it: the
  occupant lists of `lib/game/indoors.ts`, `goIn` and `remove`, and the
  finish in `lib/game/wreck.ts`.
- **A pig hurt while it climbs in stays on the mount's list.** The IN arm
  lists it at the press (0x46A2C1, vehicle 0x469FBA), and `Pig::TakeDamage`'s
  arm that cuts the climb (0x467BAA..0x467BD1) calls neither remover (0x43F880,
  0x49A3D0). The phantom fills a place for good: a BIG_GUN, a TENT_S, a tank or
  a boat is full for the rest of the battle; while it heads the list the other
  side is refused and a carrier's seated pigs show no name plate
  (0x459BC9..0x459C0D); the building's finish puts it out wherever it stands
  (0x43F68F → 0x46A5B0). On the player's turn the blow that does it is a mine
  trodden on, the door pressed in the one step after (0x40A296, 0x4A8955). A
  carrier's EJECT that picks it sends it climbing into the vehicle its own
  scan last named (0x469F7F, 0x469FB4), and crashes the exe when none is named
  (0x49A324): the core does nothing there, the one place it leaves the exe. The
  computer's vehicle plan from a full building ends in the same mid-climb drop
  (0x445213, 0x46C7ED); not reachable on the shipped maps as placed. One patch
  fixes all of it, the cut calling the remover before it drops the pig; it
  also restores the computer's wait. Source: `objects/climb-hit.md`; #737.
  Built as the exe has it: `lib/game/battle/doorCut.ts`, `list` in
  `lib/game/indoors.ts`, `phantomIn` in `lib/game/ejectPig.ts`. No patch is
  written.
- **The door scan offers a flying airship.** The vehicle scan skips kind 6, PP1,
  which nothing builds, and not kind 5, AIRSHIP1, the one flyer the game builds
  (0x46C742). So a pig within 1024 of a strike's airship boards it
  ([airship-boarding.md](airship-boarding.md)). A patch would skip kind 5 too,
  and the next defect would go with it. Source: `objects/airship-boarding.md`;
  #819. Built as the exe has it: `lib/game/flyingMounts.ts`. No patch is written.
- **A pig that boards an airship is never seated in it.** A vehicle's seat
  0x49A490 is run only by the ground drive (0x49DF50, reached at 0x49AA10), so
  the pig hangs unseen where its climb ended while the airship flies on, and
  drops when it leaves the map (0x49A1CE → 0x46A5B0). A patch would seat it from
  the flight as well, if the door is kept. Source: `objects/airship-boarding.md`;
  #819. Built as the exe has it: `settle` and `remove` in `lib/game/indoors.ts`,
  pinned by `unit/airshipBoarding.spec.ts`. No patch is written.
- **The vehicle a seated pig's scan named stays named after it drives off**,
  until it is destroyed (0x49A1A0..0x49A1A8). A seated pig never scans again
  (0x46D906..0x46D965), and from a full BIG_GUN or TENT_S the building scan
  skips its own building, so the vehicle scan's answer is kept. 60 then takes
  the pig from the building to that hull wherever it stands, because the IN arm
  tests neither distance, room nor side (0x469F21). Source:
  `objects/building-to-vehicle.md` § The scan does not run again while the pig
  sits (senyaak/pigs-disasm#305); #438. Built as the exe has it: `doorScan` in
  `lib/game/indoors.ts`.
- **A scout, a sniper or a spy inside a mount shows on the other sides' map.**
  These three classes are kept off the map on the other sides' turns by a word
  that means "no blip", 0xFF (0x440C89). A pig in a building or a vehicle is
  kept out of the picture by the sign of the same word, turned round just before
  the hand-over (0x440E0F), and the library drops the blip only for 0xFF as it
  was written (dll 0x1000493A). So the blip comes back for such a pig inside,
  and white, not in its side's colour, since the word's size has the white bit up
  (dll 0x10004991, 0x100049A1). What 0xFF was meant for is inferred from its one
  reader. Source: `scanner/inside-blip.md` § A defect of the exe
  (senyaak/pigs-disasm#365); #812. Built as the exe has it: `pigBlips` in
  `lib/game/scanner.ts`, pinned by `unit/insideBlip.spec.ts` and
  `e2e/002/inside-blip.spec.ts` ([scanner.md](scanner.md)). A patch would hand
  the library nothing for such a pig, skipping 0x440E16..0x440E20. None is
  written.
- **The friction cap of a two-body contact counts the second body with the
  wrong sign.** 0x410F70 cuts the friction so that it changes the contact
  point's relative velocity by no more than the slip, but it measures that
  change as the first body's share MINUS the second's (0x4112BF..0x411310,
  0x41137E, 0x4113B8), where the second body is handed `-F` and the change is
  the sum. Between two pigs, mass 30 each, it measures nothing and never acts:
  the full `mu J` is taken even where it reverses the slide. The one-body
  contacts (the ground, a building, anything at rest) are not touched by it.
  Source: `movement/pig-contact.md` § The friction cap with a second body; #194.
  Built as the exe has it: `surfaceImpulse` in `lib/game/contactResponse.ts`, for
  a loose piece of scenery and a pig in the air, and `respondPigToBody` in
  `lib/game/pigContact.ts`, for two pigs in the air (#769).
- **A box met on a z face is touched on the opposite face.** 0x403320 works out
  where the line to the overlap goes through the met box, and for a z face
  writes the point with the sign of z turned round (0x403C46..0x403C52,
  0x403D33), so it lies the box's whole depth away; the normal is right. A body
  that meets a thing along that thing's z is turned as if it had been touched on
  the far side. Source: `movement/box-box.md` § `0x403320`; #1228. Built as the
  exe has it for a piece of scenery knocked loose: `boxContact` in
  `lib/game/boxContact.ts`, pinned by `unit/boxContact.spec.ts`. The value a
  patch would take: the point where the line passes the face it was tested
  against. No patch is written.
- **A ramp's, a step's or a roof's box has its length and its width exchanged.**
  The arm that turns a tilted piece's body resizes its box to a plank in the
  slope's plane, and hands the piece's width (field 8) to the body's x, which the
  turn has just laid along the slope, and the slope's length, the whole of
  `hypot(field 9, field 10)`, to its z, across it (0x4AAED8..0x4AAF3E; the arm for
  a body with no box yet the same, 0x4AAD0D..0x4AAD50). So CAMP's `BRID2_S` has
  a box 512 along its 724 of slope and 724 across its 512 of width: the slope's
  two ends are bare and the box sticks out 106 past each side. A step 256 wide has
  only the middle of its slope, from 171 over its foot, and cannot be walked up.
  Source: `objects/ramps.md` § The tilted piece's box; #393. Built as the exe has
  it: `plankOf` in `lib/game/ramps.ts`, pinned by `unit/ramps.spec.ts` and
  `unit/plank.spec.ts` ([bridges-and-ramps.md](bridges-and-ramps.md)). The value a
  patch would take: the same two sizes, each on the other's axis. No patch is
  written.
- **The emitter's puffs drift mirrored.** The puff emitter 0x4754F0 builds
  each effect at the yaw `0x1000 − h` plus its arm's add, where `h` is the
  pig's heading (0x47552B..0x475535); a direction that turned with the pig
  would take `h`. So a puff leaves the pig at the right angle only when it
  faces along the map's x axis, and at the mirrored one otherwise: a fart
  drifts back from a pig facing along x and forward, through its body, from one
  facing along z. A mad pig's two ear streams cross over its head facing along
  x, go outward facing along z, and one goes forward and one back on the
  diagonals. Source: `effects/coloured-puffs.md` § The point and the direction,
  § The drift is mirrored. Built as the exe has it for the breath a pig lets
  out as it throws on a cold map ([weapons/throw.md](weapons/throw.md)), the
  ears' steam and the fart ([weapons/gas.md](weapons/gas.md) § 25 MADNESS):
  `emitterYaw` in `lib/game/emitter.ts`. A patch that only put `h` back would
  right the fart, but the ears' adds would then cross their streams at every
  heading: they want swapping too.
- **The menus stay dead after a minimise.** Code was written to stop the
  menus' frame while the window is minimised: the minimise clears a byte of
  the host (0x47EA4D) and the menus' loop runs its frame only while the byte
  is set (0x4274DD). Nothing gives it back: the byte's only set is the host's
  start, once a session (0x47F18B), and a window restored writes nothing
  (0x47EA46). So from the first alt-tab to the end of the session — even one
  made in a battle, met at the first menu after it — nothing is drawn, the pad
  is not read, the music is not kept and no battle can start; the keys still
  move the menu unseen, and only closing the window leaves. Source:
  `library/window-focus.md` § Exe defects (senyaak/pigs-disasm#648); #121.
  Not built yet: senyaak/pigs-of-worldwar#955. `[exe-fix]` The patch, for rc2, sets the byte
  back to 1, the value its one writer gives (0x47F119, 0x47F18B), when the
  window is restored.
- **A drifting stick leaves the joystick dead in the menus.** The menus' poll
  acts only when the whole word of the poll before was 0 (0x418376), and the
  stick is four bits of that word (0x45DA0B). So a stick that rests past its
  dead zone gives one step and then no push of the stick or of any button does
  anything, in every menu, until it is centred; CONTROLLER SETUP's capture
  takes no button either (0x41838B). Source: `frontend/pad-menu-poll.md`; #949.
  Built as the exe has it: `MenuPad` in `lib/game/menuPad.ts`, pinned by
  `unit/menuPad.spec.ts` R3 and `e2e/001/pad-menus.spec.ts`
  ([input.md](input.md) § The joystick in the menus). No patch is written.
- **The menus' joystick has PAUSE and word 15 the wrong way round.** The
  front end's own controller sets JOY BUTTON 10 on PAUSE and JOY BUTTON 9 on
  the word with no name, 15 (0x45DDD8, 0x45DDE1), where the bindings in force
  have 9 on PAUSE and 10 on 15 (0x482417, 0x482420). It keeps them after a cold
  start and after entry mode 3, the way back from DEMO MODE, which the shipped
  game never plays (`[host+0x488]`, 0x47E817..0x47E821), until a battle
  (0x42702C, 0x4271AA), a button bound on CONTROLLER SETUP (0x42E2FD) or a LOAD
  with nothing rebound (0x42C4D8) gives it the ones in force. The controller of the
  films and the results page, `[0x520888]`, keeps them always (built at
  0x45D326, 0x47E4CC, 0x47F553). Nobody can see it: the menus ask neither word
  for anything, and either button only holds off the next press
  (0x418376..0x4183EF); a film ends on any bit (0x480870); the results page asks
  FIRE and ACTION alone (0x48526D, 0x485291). A battle's controllers get the right ones
  (0x485B72, 0x485CFE). Source: `frontend/control-bindings.md`; #802. Built as
  the exe has it: `CONTROLLER_PAD_DEFAULTS` in `lib/game/controlBindings.ts`,
  pinned by `unit/battlePad.spec.ts` R3 ([input.md](input.md) § The joystick in
  the menus). The masks a patch would write are 0x0100 and 0x0200. None is
  written.
- **The joystick ignores the lobby's typing lock.** While a line is typed on
  NETWORK: PLAYERS, or an address on NETWORK: CONNECT, the window keeps every
  key from the menu (0x47EC1B, 0x47EC0A); the joystick's poll asks neither flag
  (0x418394). So a push walks the light over the players' names under the
  typing, and button 5 leaves the screen with the line unsent. Source:
  `frontend/pad-menu-poll.md` § The pad past the two network locks; #949. Built
  as the exe has it: `ui/network/playersScreen.ts`,
  `ui/network/kindEighteen.ts` and `ui/network/connectScreen.ts`, pinned by
  `unit/menuPad.spec.ts` R6 ([network-screens.md](network-screens.md)). The
  test a patch would make is the keys' own two. None is written.
- **The joystick's BACK out of the address entry breaks LOAD and SAVE ARMY.**
  BACK leaves NETWORK: CONNECT with the entry's lock still set
  (0x42D940..0x42D948); only entering that screen again clears it (0x42D42E),
  and no key can leave it so. LOAD and SAVE ARMY read the same lock, in the arm
  the three screens share (0x42812B, the table 0x42846C). Until then:
  - The light cannot be moved on either, by the keys or the pad, and no plate
    blinks (0x428137..0x42814E). LOAD puts it on the first slot every frame
    (0x427809..0x42780F) and loads that alone. SAVE ARMY comes up with it on
    the second slot, holds it there and writes that alone: the end of the
    leave hands the new screen the row of the one that leaves, SAVE TEAM's, 1
    (0x42A2AC..0x42A2EC). UP or DOWN pressed while the squad's screen is still
    leaving changes nothing.
  - LOAD hangs as it comes up with the first slot empty and a save in another
    (0x4277E6..0x427807). With the first slot full it hangs on DOWN when the
    second is empty and on UP when the last is (0x42A8CF..0x42A900,
    0x42A75B..0x42A78C).

  Source: `frontend/pad-menu-poll.md` § The lock BACK leaves behind; #949. Not
  built yet: here the lock ends with the screen, and LOAD and SAVE ARMY work as
  usual after it, senyaak/pigs-of-worldwar#1628. The value a patch would write
  on BACK is 0, the screen's own at its entry.
- **ESC on a rename can freeze the game.** Over a pig's or a side's name entry
  ESC runs the back routine again and again until the screen under it is current
  (0x47ED39..0x47ED54). The routine does nothing while the settled flag
  `[0x512E48]` is down (0x42D791..0x42D7A7), so an ESC pressed then never
  gets out of the loop: the picture stands and no key is heard again. The flag
  is down for the six ticks the pig menu takes to leave after RENAME (0x42A27A,
  0x426026..0x42606B), and on the one tick the name entry asks for its panel
  (0x424F2D, 0x424F7A), on RENAME TEAM's entry too. Source:
  `frontend/name-entry-back.md` § ESC, § When the flag is clear. Not
  built yet, senyaak/pigs-of-worldwar#1805: here the press is lost while the pig
  menu leaves, and closes the entry from its first frame on
  ([menu.md](menu.md)). What a patch would change: leave the loop when the back routine has done nothing, so
  that the press is lost as BACK's is.
- **The blast view starts turning off two stale stack slots.** Camera mode
  2's handler starts turning onto the pig it follows only once the look is
  more than 300 off in yaw or 150 in pitch from two stack slots
  (0x4A184B..0x4A1871), and the only call that writes them is the
  approach's 0x44E8E0 at 0x4A1578, on a frame the camera glides along the
  flat. So a camera within 7000 of the pig, which never glides, compares
  with whatever the slots held — and keeps its look, the pig off to the
  side, until something else writes them; and the test takes no `& 0xFFF`,
  so a look just under a full turn (0xFF0 against 0) starts the turning at
  once. After SHOCKWAVE the slots hold what the burst's constructor left there
  (0x487CA8, 0x487CAD), far off any angle, so the turning is up from the
  opening. Source: `weapons/fire/follow-camera.md` § A defect of the exe; #54,
  #917.
  Built as the exe has it in `lib/game/blastView.ts`: the slots keep what
  the last gliding frame wrote; a view opened by SHOCKWAVE starts with its
  burst's leftovers (`BURST_SLOTS`), one opened by a MADNESS canister's end with
  its sound's (`POP_SLOTS`), one opened by SUICIDE, a strike's bomb,
  a TNT the clock ran out over or the clock running out with empty hands
  with 0, as with `[pig+0x80]` above. The value a patch would take:
  the bearing and pitch from the camera to the pig followed, which the turning
  itself takes (0x4A1764). No patch is written.
- **PLAY THIS LEVEL can leave the camera with no pig.** The pregame card's flight
  makes the pig it looks at the camera's subject. When the card closes,
  `StartGame` hands the camera a pig: the acting one, or with canopies up the
  acting one if it is under one, else the first of the list that is. If that is the
  very pig the flight looks at, `SetSubject` returns at once (0x49EC4E), and
  leaving the flight puts back the subject from before it, which is none
  (0x49F86C). So the picture stands still from the map's middle at height 0, level
  along +x, until START OF GAME is left (0x490D2E..0x490D5A): for the whole drop
  with canopies up, and otherwise until a key, one picture with FIRE still held.
  The flight looks at the list's first pig for its first 127 steps, so a player
  meets it by pressing FIRE in the card's first five seconds when that pig is the
  opening one. Source: `turns/pregame-card.md` § The camera with no pig,
  `turns/no-pig-camera.md`; #1825. Built as the exe has it: `closeCard` in
  `three/battle/openingView.ts`, pinned by `unit/openingView.spec.ts` and
  `e2e/001/pregame-camera.spec.ts` ([generated-level.md](generated-level.md)). A
  patch would hand the pig over after the flight is left. None is written.
- **A pause in the press view leaves the camera standing still.** The end of
  the pause asks for the mode it interrupted with a second argument of 1
  (0x491F5E, 0x49219B), where the press itself asks for the press view with 0.
  Mode 0x10 takes a cut for it, raises its settled flag and from then on
  returns before it does anything (0x4A36C0..0x4A3894, 0x4A36C5): the camera
  that slid round and swung with the pig stands dead still until the skill
  hands it on. On a TNT the turn's clock ran out over it stands so until the
  charge is over, and does not follow one that is thrown. Source:
  `frontend/pause-camera.md`; #779. Built as the exe has
  it: `giveCameraBack` in `lib/game/battle/cameraBack.ts`, `pressCut` in
  `lib/game/pressCamera.ts`, pinned by `unit/pressPause.spec.ts`,
  `unit/chargePause.spec.ts` and
  `e2e/002/press-pause.spec.ts` ([camera.md](camera.md)). The value a patch
  would take: 0, the press's own, for which the view glides on. No patch is
  written.
- **A display-overlay pig at phase 4095 shows the next clip's first frame.**
  The frame is `count · phase / 4095`, so a phase of exactly 4095 is the
  clip's frame count, one past its last keyframe, and the library reads the
  keyframes of the clips laid end to end (dll 0x10011FD1..0x10011FF3). The
  load screen's look-around reaches 4095 at t = 585 ms. One frame long.
  Source: `frontend/display-overlay.md` § Every call. Built as the exe has it
  in `lib/game/loadingPig/overlayPose.ts`, pinned by
  `unit/loadingPig.spec.ts` ([load-screen.md](load-screen.md)).
- **Possibly: a corpse thrown past ±15871 is killed a second time.** The
  map bound's arm asks no health and lets out only states 8, 3 and 4
  (0x46CEB6), so a corpse in state 6 or 7 goes through it: the kill handler
  and the side's counters a second time (0x46D044..0x46D06C), then the gib
  (0x46D076). Source: `terrain/boundary.md`; #232. Built as the exe has it:
  `offTheMap` in `lib/game/walkHome.ts`, `claim` in `lib/game/corpses.ts`,
  pinned by `unit/walkHome.spec.ts` and `unit/corpses.spec.ts`
  ([map-limit.md](map-limit.md)). No patch is written.
- **Possibly: the way home's probe misses a prop on a tile far from the pig.**
  `Pig::MakeForShore` moves the pig's body to each tile it tests and sweeps it there
  (0x478B80), but the sweep's candidates are the objects filed in the cell of 2048 the
  pig is filed in and the eight around it (0x406830, 0x40686D), not the tile's. A prop
  or a pig on a tile beyond those cells is never met, and the tile is taken under it.
  Source: `water/notes.md` § Where no ray finds a shore, `movement/sweep.md`
  § The candidates; #646. Built as the exe has it: `probeAccepts` in
  `lib/game/homeProbe.ts`, pinned by `unit/homeProbe.spec.ts`
  ([map-limit.md](map-limit.md)). The value a patch would take: the cells around the
  tile tested. No patch is written.
- **Possibly: a generated level's large site found on the 201st draw is
  thrown away.** The site search counts its refusals and keeps a site that
  passes only while the count is under 200 (0x452AF5..0x452AFD), but it
  draws on after the 200th refusal (0x452ADE..0x452AEF), so a site that
  passes on the 201st draw is dropped and "Failed to find free site." logged.
  Source: `objects/hull-water-reach.md` § The generated level makes its own
  ground; #543. Built as the exe has it: `findSite` in
  `lib/game/generated/sites.ts` ([generated-level.md](generated-level.md)).
  No patch is written.
- **A generated level's mirrored pigs are not kept off water, mines,
  objects or slopes.** The drop tests a pig's tile against its busy grid only
  on the road that draws the tile; a mirrored pig's tile, turned over from
  its partner's, falls straight through to the placing (0x453E66 →
  0x453E68), so it can stand in water, on a mine, next to an object or on a
  slope. Source: `objects/gen-objects.md` § The pigs; #544. Built as the exe
  has it: `dropPigs` in `lib/game/generated/pigDrop.ts`
  ([generated-level.md](generated-level.md)). No patch is written.
- **A generated level's pigs all face the same way.** The drop draws a random
  turn for each pig and hands it to the routine that turns a pig, but it has
  already put the pig under its canopy, and that routine leaves a pig under a
  canopy alone (0x453EDA..0x453EF0, 0x47173D, 0x46AF38..0x46AF41). So every pig
  of every side keeps the yaw 0 it was made with (0x4A6946) and opens the battle
  facing the map's +x. Source: `parachute/generated-drop.md` § The facing; #1896.
  Built as the exe has it: `fieldGenerated` in `lib/game/generated/fielding.ts`
  ([generated-level.md](generated-level.md)). No patch is written.
- **A two-team mirrored generated level turns its ground and its pigs
  differently.** The ground's hills are mirrored through the middle, the
  pigs only row for row (0x453E37..0x453E66), so the second team's spots are
  not the mirror of the ground the first team stands on. Source:
  `objects/gen-objects.md` § The pigs, `terrain/gen-ground.md` § The mirrored
  level; #544. Built as the exe has it for the pigs, in `dropPigs`; the
  mirrored ground is not built yet. No patch is written.
- **A network game's custom level can have other hills on one machine.** The
  host sends one seed so that every machine draws the same hills, and the front
  end's particles keep off the shared random while a session is held (0x419230).
  The pig on the PLAYER screen does not: while that screen is still leaving, its
  idle draws from it (0x41907F), and the hills are the next two draws (0x41A83A).
  It takes NEXT PLAYER pressed within 12 pictures of leaving a pig's row, the
  start inside the screen's leaving, 21 or 17 pictures by the row, and the end
  of the pig's idle clip between the two. Read in the exe, not seen in play.
  Source: `terrain/gen-ground.md` § The generator and its seed; #925. A patch would
  make the hills from the start's seed itself, whatever was drawn since. The
  defect is not built yet: #1786 ([generated-level.md](generated-level.md)).
- **A generated level's crates share one budget of busy draws.** The count
  of draws that met a busy tile starts at 0 once for the whole level and is
  never reset between crates (0x4532DE, 0x45351E, 0x4535DF); once it passes
  1000, every crate left is skipped, a free first draw included
  (0x453524..0x45352A). So on a crowded level the later crates never appear.
  Source: `objects/gen-objects.md` § The crates; #544. Built as the exe has
  it: `placeCrates` in `lib/game/generated/crates.ts`. No patch is written.
- **A generated level's crate pick is off by one.** r is `rand % 30` and the
  row the first whose weight, taken from r in turn, leaves it 0 or under
  (0x453569..0x453579): the first row, 50 JETPACK, takes four values of r for
  its weight of three, and the last, 58 AIR STRIKE, would need r = 30 and is
  never drawn. Source: `objects/gen-objects.md` § The crates,
  `skills/crate-makers.md` § The generated level's crates; #544. Built as the
  exe has it: `crateRow` in `lib/game/generated/crates.ts`. No patch is
  written.
- **A level code's hash starts from whatever `ecx` its caller left.** The
  hash 0x41A6A0 takes its first value off its own pushed `ecx`
  (0x41A6A0..0x41A6A1), a value it is never handed: the parameters' hash
  starts from the code's length, or 0 under four characters (0x41A71D..0x41A742),
  so a code's length counts as much as its letters and every code of one to
  three characters is one level; the launch's second hash (0x41A507) starts
  from 3 after a code (0x41A7B9) and from 26 after CUSTOM on one machine
  (0x41A685), so the same code makes another ground as a custom level's.
  Source: `frontend/level-code.md` § From a code; #545. Built as the exe has
  it: `levelFromCode` and `seedFromCode` with `SecondHash` in
  `lib/game/generated/levelCode.ts` ([generated-level.md](generated-level.md)).
  No patch is written.
- **A generated level's tank or gun can stand on a minefield.** The large
  sites are tested against water, slope and each other (0x452980), never
  against the mine grid at `+0xDEE0`, which nothing but the tile pass reads.
  Source: `objects/gen-objects.md` § The mines; #544. Built as the exe has it:
  `siteLarge` in `lib/game/generated/sites.ts` reads no mines. No patch is
  written.
- **A lost turn leaves a poison-killed corpse unswept.** When no pig of a
  side can act (0x499120 at 0x48F830), `Game::NextTurn` runs the top-of-turn
  pass on the pig it passes over (0x48F946) and writes mode 3 after it
  (0x48F95B), over the mode 13 the poison's death asked for (0x494430 from
  0x467D4F); mode 3 ends in `NextTurn` with neither the pass 0x497760 nor
  0x494570 (0x4910A1). Every other turn hands over through that pass, which
  marks a corpse and runs its dying to the end. So on dry ground the corpse
  lies in state 6 through the turns after, until one ends the ordinary way,
  and the computer's enemy list, which skips only states 8 and 1
  (0x44A803..0x44A82C), counts it and can pick it as the nearest. Source:
  `turns/lost-turn-corpse.md` (senyaak/pigs-disasm#264); #634. Built as the
  exe has it: `nobodyCanAct` in `lib/game/missedTurn.ts`, `mark`
  in `lib/game/corpses.ts`, the branch in `lib/game/battle/handover.ts`, the
  pass in `lib/game/battle/hurtWatch.ts`, `onField` in
  `lib/game/targetPick.ts`; pinned by `unit/lostTurnCorpse.spec.ts` and
  `e2e/002/freeze.spec.ts` ([computer-target.md](computer-target.md),
  [remains.md](remains.md)). No patch is written.
- **A first mine laid late lays a second by itself.** With four seconds or less
  left, or the clock out during the laying, the turn's first mine gets the forced
  four seconds (0x4942FF..0x494313), whose arm expects the empty hand a charge or a
  second mine leaves. The first mine empties it only by the count of mines laid
  (0x47B374), so with another left it stays in the hand, and the press flag
  `[game+0x45D]` the shot left up, which the put-away or the plain hand-back would
  have lowered, is taken for a press on the next step (0x493B57): the pig lays the
  next mine where it stands, FIRE not touched. Source: `turns/mine-four-seconds.md`
  § Case 3 with another mine; #933. Built as the exe has it: `pressStands` in
  `lib/game/battle/mineLay.ts`, pinned by `unit/secondMine.spec.ts`. A patch would
  put the mine away with the forced four seconds, as the last mine's are. None is
  written.
- **A poisoned pig on more than ten points and less than eleven gets its card
  and then dies.** The handover takes the turn from a poisoned pig on ten
  points or fewer, 0x500 (0x48F8FB), but a pig is dead under one point
  whole, at 0x7F (0x467D15): between the two it is told to get ready, and the
  poison kills it as START OF TURN ends (0x48FE8C). HEALTH on HALF starts some
  classes on half a point, so it can be met. Not in the two hospital tents,
  whose heal comes first and cures it ([buildings.md](buildings.md)). Source:
  `turns/poison-death-turn-start.md`; #1393. Built as the exe has it:
  `missesTurn` in `lib/game/missedTurn.ts`, `newTurnBeat` in
  `lib/game/battle/turnPass.ts`, pinned by `unit/turnPass.spec.ts`. The value a
  patch would take: 0x57F at 0x48F8FB. No patch is written.
- **A dead pig is knocked up alive.** The knockdown 0x470C70 writes state 5 over
  whatever the pig was in, and no caller of it asks whether the pig is dead: a
  blade reaches one lying or dying (0x475C05..0x475C29), a round and a hull one
  still lying. `TakeDamage` refuses it (0x467AC9..0x467AE4), and it lands standing
  at no points, to be killed a second time, and counted a second time, by the pass at the
  turn's end (0x467EF2..0x467F03). A MEDIC DART gives it forty points on the way
  (0x467FD0), and it lives. Source: `damage/blade-on-corpse.md`,
  `damage/dying-body.md`; #850. Built as the exe has it: `lib/game/revival.ts`
  and its callers in `lib/game/strikes.ts`, `lib/game/bullets.ts`,
  `lib/game/ram.ts` ([remains.md](remains.md) § A dead pig knocked up); pinned by
  `unit/deadKnockedUp.spec.ts`. No patch is written.
- **A ball resting on a box's far edge is weighed as if it covered the whole
  face.** The face routine of the box-against-sphere test cuts the ball's square
  to the face on four sides, and the lower one along the face's first axis is
  compared with the wrong edge of the two (0x405DF4; the second axis has it
  right, 0x405D8A). So the area the test weighs is too large there, and it can
  name another face as the one touched. Whether the two touch does not change,
  so a blast catches exactly what it would have; a grenade off a box's edge can
  leave it a little askew. Source: `movement/box-sphere.md` § The face routine,
  0x405C80; #677. Built as it is where the face is read, a thrown lob's bounce:
  `sphereContact` in `lib/game/sphereContact.ts` (#880), pinned by
  `unit/sphereContact.spec.ts`; the test that answers only whether they touch
  has no area to get wrong (`sphereTouches` in `lib/game/orientedBox.ts`). No
  patch is written.
- **A MULTI-PLAYER pig's typed name stays with its slot through SWAP
  POSITION.** The swap exchanges the two pigs' records whole (0x42BCEA..
  0x42BD59), but the five "renamed by hand" bytes `0x51A878 + 5t` it leaves
  where they were (`refs 51A878`: the read 0x42A0AC, the store 0x42B152, the
  clear 0x42CF58). So after a pig renamed by hand is swapped away, CHANGE TEAM
  keeps the name of whichever pig now stands in its old slot and renames the one
  the player named. Source: `frontend/multi-player-setup.md` § The rows; #693.
  Built as the exe has it: `swapSetUpPigs` in `lib/game/multiPlayerSetup.ts`,
  pinned by `unit/multiPlayerSetup.spec.ts`
  ([multi-player-setup.md](multi-player-setup.md)). No patch is written.
- **The scope's object walk ends short near the map's axes.** The walk
  0x407C30 over the object grid takes each cell's LOWER edge as the next one
  to cross, at the start and after every step (0x407CFA, 0x407F62,
  0x407F8C), so on an axis the ray runs along upward its cell runs one ahead
  of the ray's, and the end test (0x407FAA..0x407FC4) stops it when the ray
  enters the end's cell. Under a ray that runs near an axis and drifts toward
  +x or +z on the other, bodies past the last cell it reached are never asked:
  80 to 88 of 512 level headings end short, the shortest at 2152, and there
  the SNIPER RIFLE's zoom goes on to ×4 past a building it should stop at.
  Source: `weapons/fire/scope-zoom-limit.md` § The object walk 0x407C30; #727.
  Built as the exe has it: `gridWalk` in `lib/game/scopeRay.ts`, pinned by
  `unit/scopeRay.spec.ts` ([weapons/scope-zoom.md](weapons/scope-zoom.md)).
  No patch is written.
- **The ground never stops the scope's zoom by itself.** The ray test 0x407FF0
  answers nothing when no body is on the ray, whatever the ground walk found
  (0x408122): the ground is only weighed against a body (0x408257). So the
  zoom goes to ×4 on a hillside 500 away. Source:
  `weapons/fire/scope-zoom-limit.md` § The ray test 0x407FF0; #727. Built as
  the exe has it: `rayTest` in `lib/game/scopeRay.ts`, pinned by
  `unit/scopeRay.spec.ts` ([weapons/scope-zoom.md](weapons/scope-zoom.md)).
  No patch is written.
- **The scope's zoom is not held to 0x1000.** `AddZoom` takes 0x4A0550's
  answer as its only bound and turns only −1 into 0x1000 (0x44F79E..
  0x44F7BC): nothing takes the smaller of the two. So a body farther than 4096
  down the sights lets the zoom past ×4, up to ×7 at 8192, while open ground
  stops at ×4; past 0x1000 the aim step's product turns negative and sits on
  its floor. Source: `weapons/fire/scope-zoom-limit.md` § The cap; #727. Built
  as the exe has it: `updateZoom` and `zoomedStep` in `lib/game/zoom.ts`,
  pinned by `unit/scopeZoom.spec.ts`
  ([weapons/scope-zoom.md](weapons/scope-zoom.md)). No patch is written.
- **A world sound that rides nothing comes back from the pause louder than it
  went.** A positional sound at a point keeps its volume BEFORE the fall-off
  on its channel (0x43C9C0 at 0x43AEB5) and is heard at the volume after it
  (0x43CA10 at 0x43AEC3). The pause's unmute hands the kept volume back to
  every channel 0..11 (0x43A6F8..0x43A70E), and the setter puts it on a
  channel with no object at once (0x43C9E3..0x43CA04), where nothing places it
  again: such a sound plays on to its end at its own volume, without the
  fall-off — a bang far off is as loud as one under the camera. A sound that
  rides its object is placed again the next step and is not touched. Source:
  `anim/pause-sound.md` § The unmute, `anim/audio-events.md` § Where the sound
  is; #714. Built as the exe has it: `unmute` in `audio/ears.ts`, pinned by
  `unit/pauseSound.spec.ts` ([pause.md](pause.md)). No patch is written.
- **A line of speech stopped in mid-refill freezes the game for a tenth of a
  second. Not reproduced: a thread race.** A line plays from a stream that
  Windows' timer thread refills every 200 ms under a lock (0x43CF41,
  0x43D810). The stop, which ends every line, played out or cut, takes the
  same lock before it kills the timer; when a refill holds it, the stop waits
  for it with a flat `Sleep(100)` on the thread that called it, the game's own
  (0x43DDAF..0x43DDBB), so no picture is drawn and no input taken meanwhile.
  Only the timing of the two threads decides it, never a state of the game: the
  same play can stall once and not the next time. So nothing deterministic can
  be built, the core stops a line at once (`stop` in `audio/speech.ts` and
  `audio/sarge.ts`, `cut` in `audio/pigVoice.ts`), and no patch is needed.
  Source: `speech/stream-stop.md` § The stop 0x43DD80; #780.
- **The local player's aim dial keeps the last weapon's face after a quick
  menu.** The face, the stops and the needle's first angle are chosen for that
  side only when the skill menu shuts with the weapon slot's counter at 0
  (0x4594EF). The counter starts at 0x13 and drops 4 a picture while the menu
  is up (0x45927D); a menu shut before it reaches 0 gets no choice, and the
  return at 0x459256 leaves the counter where it stopped, so the next menu
  needs fewer pictures. A rifle taken out of a menu open four pictures after a
  mortar shows the mortar's face, its stop, and a needle held at 45° up.
  Source: `library/aim-dial.md` § Defects in the exe; #725. Built as the exe
  has it: `dialPicture` in `lib/game/aimDial.ts`, pinned by
  `unit/aimDial.spec.ts` ([hud.md](hud.md)). No patch is written.
- **The strength strip never shows health gained, and loses a side for good
  once it shows it at 0.** The bar's copy of each side's health
  `[bar+0x8FC]` is seeded only from −1 and only ever drops by a point a frame
  toward the side's health (0x45F009..0x45F017, 0x45F0A8..0x45F0B3); nothing
  raises it and nothing writes −1 again (`objects/field-refs.py 8FC`). So a
  heal or a death match's comeback never shows, and a side once shown at 0 has
  no slice in any strip after. Source: `turns/strength-strip.md` § The strip;
  #729. Built as the exe has it: `stripFrame` in `lib/game/strengthStrip.ts`,
  pinned by `unit/strengthStrip.spec.ts`
  ([strength-strip.md](strength-strip.md)). No patch is written.
- **Team Lard's strip shades to a pale peach.** Row 1's second colour takes
  0x46 off each channel with no floor and packs them by shifts, so Lard's
  green, 0x20, goes negative and fills the red and alpha bytes with its sign:
  0xFFFFDAB9 where a darker magenta was meant (0x45F11C..0x45F143). Source:
  `turns/strength-strip.md` § The strip; #729. Built as the exe has it:
  `stripShade` in `lib/game/strengthStrip.ts`, pinned by
  `unit/strengthStrip.spec.ts` ([strength-strip.md](strength-strip.md)). No
  patch is written.
- **An empty address searches 10.11.11.116.** ENTER on an empty field of
  NETWORK: CONNECT's address entry connects to the string at 0x4C0E9C, a
  private address of the developer's own network (0x42E99A). Source:
  `frontend/network-connect.md` § The address entry; #701. Built as the exe
  has it: `searchedAddress` in `lib/game/network/address.ts`, pinned by
  `unit/networkAddress.spec.ts`. No patch is written.
- **A 31-character address takes no key.** The address entry tests the length
  before the key (0x42E663..0x42E675), so past 30 characters not even
  BACKSPACE or ENTER is taken; the menu keys are shut out while the entry is
  open (0x47EC0A), so no key leaves the screen. Source: `frontend/network-connect.md`
  § The address entry; #701. Built as the exe has it: `typeAddress` in
  `lib/game/network/address.ts`, pinned by `unit/networkAddress.spec.ts`. No
  patch is written.
- **The TCP/IP games list refreshes only hourly.** Once an address is
  confirmed the games' poll waits 360000 hundredths of a second, not the 500
  the local network's search waits (0x42F00B..0x42F01C): a game hosted after
  the first look never shows up. Source: `frontend/network-connect.md`
  § Record 48; #701. Built as the exe has it: `gamesEvery` in
  `lib/game/network/lobby.ts`, pinned by `unit/networkLobby.spec.ts`. No patch
  is written.
- **A failed connect or join reaches the next screen anyway.** NETWORK:
  CONNECT does not read what the connection answered (0x42E986), and NETWORK:
  GAMES does not read what the join answered (0x42E85A): the games list or the
  PLAYER screen opens over nothing. Source: `frontend/network-connect.md`;
  #701. Built as the exe has it: `ui/network/connectScreen.ts`,
  `ui/network/gamesScreen.ts`. No patch is written.
- **The lobby cuts names at 16.** The player's entry holds 16 bytes of name
  before its type is written over the 17th (0x460CBF..0x460D29). Source:
  `frontend/network-lobby.md`; #701. Built as the exe has it: `shownName` in
  `lib/game/network/lobby.ts`, pinned by `unit/networkLobby.spec.ts`. No patch
  is written.
- **A departed player's lamp can stay lit.** The lamps are by slot and only a
  READY or a NOT READY changes one (0x461006..0x46103A); a player who leaves
  sends neither, so the slot the next player moves into keeps the light, and
  TAB can start with a player who never lit it. Source:
  `frontend/network-lobby.md`; #701. Built as the exe has it: `setLamp` and
  the session in `ui/network/session.ts`, pinned by
  `unit/networkLobby.spec.ts`. No patch is written.
- **A message typed in a battle goes nowhere.** RETURN shuts the network
  battle's chat line as if the message were sent, and it is not: the send asks
  the front end's pointer to the network object (0x497ADC), which every way
  into a battle clears (0x42EDDC), and a chat message that did reach another
  machine's battle would be dropped there (0x46106D). Nothing says so to the
  one who typed it. Source: `frontend/network-chat.md` § The battle: typing;
  #719. Built as the exe has it: `typeBattleLine` in
  `lib/game/network/battleLine.ts`, pinned by `unit/battleLine.spec.ts` and
  `unit/networkLink.spec.ts` ([network-battle.md](network-battle.md)). No patch
  is written: it would have to say where and how a message that arrives is
  shown in a battle, and the exe has no picture of one.
- **The battle's chat line leaves the middle of a larger screen.** It is
  printed centred on (320, 240), written as two constants (0x45B838, 0x45B840),
  where the battle's other centred words take the screen's own halves
  (0x45BEA9, 0x45AA54). At 640x480 that is the middle; at 800x600 and 1024x768
  the line stands left of it and above it, and a long one runs off the left
  edge first. Source: `frontend/network-chat.md` § The battle: typing;
  #873. Built as the exe has it: `CHAT_LINE` in `ui/hud/chatLine.ts`, pinned by
  `unit/dashboardAnchors.spec.ts`. A patch would take the halves of the screen's
  size. None is written.
- **Small letters typed in a battle come out as slivers and accents.** The
  network battle's chat line prints what is typed as it was typed
  (0x45B80A..0x45B875), where the lobby's box makes capitals of it (0x431D90),
  and the battle's font has no small letters: their places hold slivers, four
  marks and accented capitals.
  Source: `frontend/network-chat.md` § The battle: typing; #719. Built as the
  exe has it: `battleLineShown` in `lib/game/network/battleLine.ts`, pinned by
  `unit/battleLine.spec.ts` ([network-battle.md](network-battle.md)). No patch
  is written.
- **The network level list ignores the player count.** MULTI-PLAYER SELECT
  LEVEL in a network game offers the levels two sides can play whatever the
  game holds (0x428354..0x4283B5), so a four-player game is offered BOOM,
  LECPROD and BHILL, lit. Source: `frontend/skirmish-level-select.md`; #701.
  Built as the exe has it: the level list opened for two in
  `renderer/src/main.ts` (`NET_SIDES`). No patch is written.
- **At night a hoof throws a puff in water alone.** Init's hoof arm fills a cloud on
  a map of moods 2, 3 and 4 only for id 0x27, the water's; ids 0x28..0x2B get their
  records and skip the fill (0x48936C..0x489396), so a night step on grass, sand,
  snow or ice shows nothing, or whatever the memory held. Source:
  `effects/hoof-puff.md` § At night; #763. Built as the exe has it for a slot never
  used, which shows nothing: `throwHoofPuff` in `lib/game/hoofPuff.ts`, pinned by
  `unit/hoofPuff.spec.ts` ([effects.md](effects.md)); the leftovers are #763's. A
  patch would fill the night's as the day's. No patch is written.
- **A lit drum's flash goes out long before the drum does.** Effect 0x13 is hung on the
  drum and lays two more glows a third of the time as it burns (0x48ACCB), but its
  update looks its parent up among the projectiles alone (0x48A5E1), does not find a
  pickup there, and parks the effect for good on its first frame (0x48A607). So only the
  two it is born with are seen, for 0.6 s of a count of 1 to 1.6. Source:
  `effects/lit-drum.md`; #754. Built as the exe has it: `throwFlash` in
  `lib/game/litDrum.ts`, pinned by `unit/pickupDamage.spec.ts`
  ([pickup-damage.md](pickup-damage.md)). A patch would find the drum. None is written.
- **Whether a blast throws a crate still under its canopy is the heap's.** The
  sweep's gate on what it may throw reads the byte `[obj+0x89]` (0x40A2C8), which
  only a breakable has. On a pickup it is a byte of the pointer to its canopy
  (`[obj+0x88]`), so such a crate is thrown when that byte of the address the
  canopy was given happens to be 0. Source: `weapons/fire/phantom-sweep.md` § What
  the type switch spares; #1075. The core keeps no heap and never throws one: `lib/game/crateWorld.ts`, `sweepable`
  ([thrown-crate.md](thrown-crate.md)). No patch is written.
- **A hoofprint outlives its turn.** A mark on the ground keeps the battle
  clock of its birth (0x44B2F2) and its life left is birth + life − clock
  (0x44B440), while `Game::NextTurn` puts that clock back to 0 (0x48F4E5): a
  print whose ten seconds are not out at the change gains the whole of the
  turn's clock. It goes only when some turn's clock gets to its birth plus ten
  seconds, so every turn that changes sooner carries it on again, with no upper
  limit. Source: `effects/hoof-print.md` § A print outlives its turn; #764. Built as the exe has it: `nextTurn` in
  `lib/game/groundMarks.ts`, pinned by `unit/groundMarks.spec.ts` and
  `unit/hoofprint.spec.ts` ([hoofprints.md](hoofprints.md)). No patch is
  written.
- **A scorch outlives its turn.** The same sum as the hoofprint's, on a mark of twenty
  seconds: its birth (0x44B2F2) plus its life less a clock (0x44B440) that
  `Game::NextTurn` puts back to 0 (0x48F4E5). So one laid in a turn's last twenty
  seconds, or in the wait after a shot that ends the turn, lies on into the next,
  at full strength, until some turn's clock gets to its birth plus twenty seconds.
  Source: `effects/blast-scorch.md` § The draw; #846. Built as the exe has it:
  `nextTurn` in `lib/game/groundMarks.ts`, pinned by `unit/scorch.spec.ts` R5
  ([scorches.md](scorches.md)). A patch would restart the births with the clock. None
  is written.
- **SUPER TNT's scorch lacks a strip of its far sides.** The mark's builder keeps eight
  points a side (0x44C122, 0x44C186), one too few for the widest square, 3584, unless
  its near edge lies on a tile line: it stops at the last line it had room for, up to
  511 short along +x and along +z, and the image is cut there with it. No other weapon
  is that wide. Source: `effects/blast-scorch.md` § The builder; #846. Built as the exe
  has it: `SCORCH_POINTS` in `lib/game/scorch.ts`, pinned by `unit/scorch.spec.ts` R4
  ([scorches.md](scorches.md)). A patch would keep nine. None is written.
- **A hoofprint asks whether the wrong pig is in the air.** The mark is handed
  a place and a yaw and not the pig, and its builder asks the feet of the pig
  whose turn it is (0x44BCD9..0x44BCE1), where the footstep that lays it asks
  the feet of the pig stepping (0x4750CD). So another pig's step on the ground
  leaves nothing while the acting one is in the air. Source:
  `effects/hoof-print.md` § Type 3; #764. Built as the exe has it: `hoofprintOf`
  in `lib/game/hoofprint.ts`, pinned by `unit/hoofprint.spec.ts` R3. The value a
  patch would use is the stepping pig's own `[pig+0x382]`. No patch is written.
- **A medic's dart or ball out of a tank leaves off its aim.** Taking the weapon up
  in a vehicle lifts the barrel to 0x200 and leaves the pig's own aim where it was
  (0x4691B1..0x469250), the computer aims by the barrel (0x448D3D), and the round
  leaves at the pig's own (0x47ACB0, 0x47B24E): 45° under for a pig that got in level,
  and by whatever its aim has kept since otherwise, from a last ball thrown on foot or
  from an earlier draw in the seat. Source: `weapons/heal-from-vehicle.md` § The
  computer's aim with 17 and 33; #867. Built as the exe has it:
  `lib/game/ownAim.ts` and `lib/game/seatShot.ts`, pinned by
  `unit/healFromVehicle.spec.ts` R4 ([heal.md](heal.md)). A patch would hand the
  round the barrel's angle. None is written.
- **A tank's gun stays up after the last MEDICINE BALL.** The throw takes the weapon
  out of the hand itself (0x47B287..0x47B298), so the put-away at the clip's end and at
  the turn's leaves before it lowers the turret (0x4692B6..0x4692BD), until a weapon
  drawn there is put away. Source: `weapons/heal-from-vehicle.md` § The clip runs in the
  vehicle; #867. Built as the exe has it: `letGo` in `lib/game/ownAim.ts`, pinned by
  `unit/healFromVehicle.spec.ts` R4. A patch would lower the turret with the hand
  emptied. None is written.
- **A pistol misses the pig right in front of it.** A gun's round starts beside the hand,
  and nothing tests that spot (0x47A0DC; 0x479F60..0x47D080, 0x431F00..0x43854C). The first
  test is the next frame's, along that frame's whole travel (0x41678C..0x4167D7,
  0x41688B), and a round that starts it inside a box and ends it outside meets nothing. The
  pistol's starts 154 in front of its pig, inside any pig nearer than about 74 to it: level
  it goes through, and it hits a touching pig only aimed 56 to 67 degrees up or almost
  straight down. The other guns' start nearer and hit, but aimed steeply down at a touching
  pig they miss the same way: from about 51 degrees for the rifles and the darts, 65 for
  the machine gun and the sniper rifle, 68 for the shotguns, 73 for the heavy machine gun.
  Source: `weapons/fire/muzzle-in-box.md`; #1583. Built as the exe has it: `birthOffset` in
  `lib/game/bullets.ts` and `lib/game/frameWay.ts`, pinned by `unit/muzzleInBox.spec.ts`
  and `e2e/000/muzzle-in-box.spec.ts`
  ([weapons/shell-contacts.md](weapons/shell-contacts.md)). A patch would test the spot
  too. None is written.
- **A medic's dart ends in the tank it is fired from, or under the ground.** It starts
  at the bottom of the hull, 96 under flat ground (0x47A0DC), and nothing takes the
  hull out of the physics (0x47AC0F). Aimed steeply it is met by its own tank
  (0x4063A2..0x40645C), and level or down it flies on under the ground. Source:
  `weapons/heal-from-vehicle.md` § The round and its own hull; #867. Built as the exe
  has it: `SEAT_HAND` in `lib/game/seatShot.ts` and `leftToEnd` in
  `lib/game/frameWay.ts`, pinned by `unit/healFromVehicle.spec.ts` R4. A patch would
  start the round at the muzzle. None is written.
- **A weak MEDICINE BALL bounces about inside the tank it was thrown from.** The
  throw takes the pig's own body out of the physics and not the hull's
  (0x47B1DB), and no sweep asks whose a shot is (0x406660). The least throw at a level
  aim is turned back by the nose from the inside, in a TANK and an AM_TANK alike; one of
  half the gauge or more is out. Source: `weapons/heal-from-vehicle.md` § The
  round and its own hull; #867. Built as the exe has it: `meetSeat` in
  `lib/game/lobs.ts`, pinned by `unit/healFromVehicle.spec.ts` R4. A patch would
  pass over the thrower's own hull. None is written.
- **A crate thrown past one edge of the map comes in from the other.** An awake pickup's
  update holds it to ±12288 on x and z, but the arm for z over +12288 writes the
  negative bound (0x4651A9..0x4651BF) where its twin for x writes the positive one
  (0x464B17). So a crate, a promotion point or a drum thrown over that line is at the
  opposite edge the same frame, still flying as it was. Source:
  `objects/pickup-bounds.md`; #813. Built as the exe has it: `hold` in
  `lib/game/wokenCrates.ts`, pinned by `unit/thrownCrate.spec.ts`
  ([thrown-crate.md](thrown-crate.md)). A patch would write +12288. None is written.
- **A promotion point that lands while it should be up sinks into the ground.** Its bob
  adds to the height it finds (0x464D82, 0x464DEB), and nothing but the bob writes its
  count. So one a blast has thrown that comes down between its rise and its fall lies on
  the ground, then sinks the 75 it still owes and goes on between there and the ground;
  one a death match lifts back to its spot at that time does the same. The end of its cycle puts up only a centre under the ground
  (0x464E72..0x464EB9), and this one's is still some 115 over it. Source:
  `objects/pickup-height.md` § The medal's count is the arm's alone; #1654. Built as the exe has it:
  `lib/game/medalSpins.ts`, pinned by `unit/medalSpins.spec.ts` ([medal.md](medal.md)). A
  patch would start the count again when it lands. None is written.
- **A drum that burns out under its canopy leaves the canopy hanging.** In a death match a
  drum driven into, sunk or thrown off the map while it burned comes back with the rest of
  its fuse ([death-match.md](death-match.md) § The pickups). That is 40 frames at most and
  a canopy lasts 45, so it goes up under it. The fuse's end goes straight to the blast and
  the reset (0x46515A, 0x46516D), and neither tells the canopy to finish, as a touch
  (0x4665CA) and the 45 frames (0x466189) do; the next release writes a new one over it
  (0x46611C). So it hangs in the air, over nothing, for the rest of the battle. Source:
  `objects/vehicle-touch.md` § Gone, or back in the score game; #1653. Built as the exe has
  it: `burntOut` in `lib/game/airDrop.ts`, pinned by `unit/deathMatchPickups.spec.ts` R3
  and `unit/hangingCanopy.spec.ts`. A patch would finish it with the drum. None is written.
- **A pig that has just been given rounds is told it has too many toys.** A pig with
  fifteen skills that a crate still under its parachute comes down on is handed it. When it
  holds that skill the rounds are added, and the hand-over then goes to the test meant for a
  crate with no slot to go to, which counts the slots and not whether anything was given
  (0x46577B → 0x46584A..0x465927): "this little pig already has too many toys to play with",
  and the "oww". Source: `skills/full-kit-crate.md`; #814. Built as the exe has it:
  `handOver` in `lib/game/scenery.ts`, pinned by `unit/cratesMet.spec.ts` R3
  ([thrown-crate.md](thrown-crate.md) § Who takes it). A patch would leave after the stack
  as a new slot does (0x465845). None is written.
- **Bushes thud like crates and houses rustle like bushes.** A loose piece of scenery
  picks its thud by two pairs of tests on its kind, and the first leaves the second
  nothing to decide (0x48E99B..0x48E9AD on the ground, 0x48EE6B..0x48EE7D on a body): all
  under 0x4E, BUSH1 and BUSH2 among them, thud `I_PICKUP`, and all from there up, every
  wall, floor and roof among them, rustle `P_BUSH`. The ranges the tests name read as if
  the rustle were meant for the plants, which is a guess. Source: `objects/prop-thud.md`; #813. Built as
  the exe has it: `rustles` in `lib/game/pieceThud.ts`, pinned by
  `unit/pieceThud.spec.ts` ([loose-scenery.md](loose-scenery.md)). No patch is written.
- **A pig keeps pushing at a corner with the way out clear.** The sidestep
  remembers its side and tries no other while it does (0x479383..0x4793A8). When that
  side closes, into an inner corner, the pig stands with the other side clear until 26
  tries have been refused (0x4794F8..0x47950C), about a second. Source:
  `movement/sidestep.md` § Which way, § Refused; #941. Built as the exe has it:
  `sideToTake` and `refuse` in `lib/game/sidestep.ts`, pinned by
  `unit/sidestep.spec.ts` R3 ([walls-and-slopes.md](walls-and-slopes.md)). A patch
  would take the clear side on the first refusal. None is written.
- **A pig sliding along a wall on a slope leaves the ground.** The sidestep moves x and
  z and never asks for the ground's height (0x4793BC..0x4794E1), where every other step
  does. So the pig hovers or sinks by what the ground falls or rises under its slide,
  until its next plain step. Source: `movement/sidestep.md` § How far; #941. Built as
  the exe has it: `keptAt` in `lib/game/sidestep.ts`, read by `lib/game/locomotion.ts`,
  pinned by `unit/sidestep.spec.ts` R4. A patch would put the pig on `GetGroundY` there,
  as the plain step does (0x478EF1). None is written.
- **Once in 256 frames a pig walking into an object stands for one.** The step up is
  left out while its frame counter is 0 (0x478F02), and the counter is a byte that every
  update raises (0x46CBED), so it comes round to 0 by itself 10.24 seconds after the
  last try, and again every 10.24 after that. Source: `movement/sidestep.md` § When it
  is tried; #941. Built as the exe has it: `raiseStepCount` in `lib/game/sidestep.ts`,
  pinned by `unit/sidestep.spec.ts` R5. A patch would hold the counter at 255. None is
  written.
- **A pig in the water inside the end of a bridge holds the turn's end, for ever unless it
  is shoved out.** A step an object refuses ends the walk ashore (0x46B8CC..0x46B8DB), and
  the count in the water sends the pig off again (0x47004A), to be refused every second
  frame with nothing that gives up (0x46DCEB..0x46E10D). The step is refused where the spot
  64 ahead is not clear (0x46AB36..0x46AC1B; with it clear the pig swims out through the
  piece, 0x46B3E3..0x46B52C), the spot 16 ahead meets the piece (0x478E73), the same spot
  128 up meets it too (0x478F6C), and so do the spots 32 to either side
  (0x47911A..0x4793A8); else it climbs on or slides round. So it takes a pig 64 or more
  inside the side it makes for. What it
  runs into is knocked loose (0x4773E0..0x47752F), but not a piece the map marks fixed
  (0x4A97AE), as it does most bridges, unless ten bodies are awake (0x4A978E), nor a
  building, which is never woken (0x4773CE). Its frames
  in the water keep the wait up (0x47000D), and the wait has no limit
  (0x495288..0x495329). A class the water bites dies there and frees it; a class it spares
  in a one-player game (0x47009C) does not. The one other way out is the drop and shove
  0x47D800, which throws a pig more than 32 into any piece off it, away from the piece's
  middle (0x47DCB9..0x47DDBC): the wait's own comes after the flag this pig keeps up
  (0x49530B), but any pig's plain landing asks it (0x470B20), and so do the ways out of a
  vehicle onto dry ground and of a building (0x47CA95, 0x47CB3E). So the turn never ends
  when none of the three comes, or none throws it clear. Source: `terrain/boundary.md`
  § How it walks, `turns/drop-and-shove.md`; #1357. Built as the exe has it: `stride` in
  `lib/game/walkHome.ts` and `lib/game/battle/dropAndShove.ts`, pinned by
  `unit/swimHold.spec.ts` ([water.md](water.md)).
  `[measured]` in the remake, a pig alone put down at each spot of water inside an object,
  on a grid of 10 units: held at 6 of LAKE's 128, 22 of ONEWAY's 132 and 4 of
  ISLAND's 48, in the bridge ends BRID2_S and BRIDGE_S, and on no other map (RUMBLE's
  5208 a quarter of them). None of 586 pigs thrown into the water at
  one of ONEWAY's came down so deep. A patch would let a walk refused so many
  times running go through the piece; the exe's own rescue of a pig stuck in a wall
  passes this walk over (0x46FE24). None is written.
- **A sweeping pig's footfalls run together.** A burst of 9, 10 or 14 turns its pig left
  first, and the turn on the spot is put on with the rate -1 for that (0x46C3C6,
  0x471F0A). The arm that then moves its cursor forwards for the turn right never writes
  the rate (0x46C3F1..0x46C406), and the advance takes the direction of the event rows
  from it before it looks at the step (0x473356..0x473367). So on the way right the two
  footfalls sound on two frames running as the clip starts over, and not as the feet come
  down. Source: `weapons/fire/burst.md` § What is heard of it; #766. Built as the exe has
  it: `Anim.drive` in `lib/game/anim.ts` and the driven clip's pump in
  `lib/game/keyFrames.ts`, pinned by `unit/burstSweep.spec.ts`
  ([weapons/bursts.md](weapons/bursts.md)). A patch would take the direction from the
  step. None is written.
- **A round in a pig is heard as a rumble.** The impact sound `I_BULIT1` is asked for at
  volume 100 and a pitch of `rand & 7` (0x478925..0x478939), where every other call passes
  a pitch near 100: a few hundredths of its recorded speed, never under 100 Hz
  (0x43CB73..0x43CB86). Source: `weapons/fire/hit-by-projectile.md` § The sounds; #1563.
  Built as the exe has it: `roundInPig` in `audio/battle.ts`, pinned by
  `unit/roundSounds.spec.ts` R3 and `unit/voice.spec.ts`. A patch would ask for a pitch of
  100 with the spread on it. None is written.
