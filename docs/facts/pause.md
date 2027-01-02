# The pause

**PAUSE, ESC by default, stops the battle, and a pause stops the WORLD while the CAMERA goes
touring.** `ui/battle.ts` owns one flag and each domain reads it in its own
way. The world stops because `running` gates the whole frame in
`three/battle.ts`, so `engine.update` is never reached and the fixed-step
accumulator never sees the time. The sound goes quiet sound by sound, as the
exe's does (THE SOUND, below). The dashboard keeps
drawing on a delta of ZERO, so the bar stops scrolling — with two exceptions: the name plates, which the pause's camera holds up and which go on
fading in under it ([hud.md](hud.md)), and the MAP, because its size
belongs to the camera rather than the world.

**And a paused mission is NOT a still picture — the camera FLIES.** The exe
hands it mode 7, the same MAP VIEW skill 63 enters and a generated level's
card stands under ([generated-level.md](generated-level.md) § The pregame
card), whose per-frame handler
advances a bearing six of 4096 EVERY frame and puts the camera at
`x = 11000·cos θ`, `z = 11000·sin 2θ` — the sine's index doubled, so the path
is a FIGURE-EIGHT about the world origin — at the height of the map's own
highest ground. What it looks at is a pig, eased in at a thirteenth a frame,
changing every 126 frames or when the flight comes within 4408 units of it.
`lib/game/mapView.ts` carries the path and `lib/game/mapFlight.ts` the camera's
way along it. So `three/battle.ts` takes a
`paused` predicate BESIDE `running`: the first says the world has stopped, the
second says what to do instead of nothing.

`[exe]` **The end of the pause gives the camera back with a CUT**, by CONTINUE
or the pause button (0x49219E, 0x491F61; `frontend/pause-camera.md`): the press
view to a place of its own, where it then stands still, and the camera on a
dying pig to its place over the body once more. What each does, and the modes
whose cut is not built, is [camera.md](camera.md)'s. `pauseClosed` on the
battle, `lib/game/battle/cameraBack.ts`. It touches the camera's state alone,
and a network battle, whose button stops nothing, never comes to it.

**Switching subject with a still camera is the VICTORY camera, not this one**
(`lib/game/endOfGame.ts`, one survivor every two seconds). That mistake was
built once, off a note that had read only the subject half of mode 7 — and on
a one-pig map it produced a camera that never moved at all.

The menu itself is
`lib/game/pauseMenu.ts` (five rows and no more: the exe's lit row dispatches
through a five-entry jump table) drawn by `ui/pauseMenu.ts` on the HUD canvas,
and it is driven by the battle's own keys because the exe reads one pad. Two
things follow. **The pause is the battle's own action, on whatever key PAUSE is
bound to ([input.md](input.md)), never `menuEscape`** — that one is in
`MENU_ACTIONS`, which the battle deliberately drops.

- `[exe]` **Every battle of one machine pauses, MULTI-PLAYER on it
  included.** Only the NETWORK game (`[game+0x320]` = 1) skips the pause:
  there the button sets no mode and the panel is drawn over a running battle
  (0x45BF43..0x45BF55, `frontend/network-pause.md`); in every other game the
  button stops the battle with the ordinary pause
  (`frontend/escape-and-pause.md`). A network battle's button stops nothing
  (`pauseStopsBattle`, [network-battle.md](network-battle.md) § The pause
  button); `[gap]` the panel it opens there is not built (§ Not built yet
  there). Specs `e2e/001/multiplayer.spec.ts`, `unit/pauseMenu.spec.ts`,
  `e2e/001/network-battle.spec.ts`.

- `[exe]` **A battle never opens paused.** The pause's mode is written by the
  pause button alone (0x491FD2, `anim/pause-sound.md`), and each battle's game
  object is built anew (0x48EFC0 at 0x485DE8, `turns/mode-machine.md`). So
  `ui/battle/open.ts` clears the pause with the rest of the last battle's
  state; left on, it took the next battle's first FIRE as its CONTINUE. Spec
  `e2e/002/pause.spec.ts`.

- `[exe]` **AIM // LOOK held through the pause is still held after it**: the
  aim view comes back when the pause closes, unless the key went up meanwhile
  (`objects/barrel-hidden.md` § What the player sees, 0x492E34..0x492E5F).
  Code: `ui/battle/pause.ts`, `releaseAllBut` in `input/controller.ts`; specs
  `unit/heldAcrossPause.spec.ts`, `e2e/002/hidden-barrel.spec.ts`.
- `[gap]` **A walk or turn key held through the pause is let go here.** The exe
  lets no key go: it reads those off the same word as the aim key, afresh on
  every pass (0x492BB2), so the pig walks on when the pause closes.
  senyaak/pigs-of-worldwar#1548.

- `[gap]` **The flight begins on its path here.** The exe's swings out to it from
  where the camera stood when the pause opened, its look going over from the pig it
  was on, as the pregame card's does from the map's middle: the mode is asked for
  without the snap (0x49205C..0x49205F, 0x4A0C1F..0x4A0C54;
  `frontend/pause-camera.md` § Opening).

**THE SOUND: the pause keeps the world's sounds and the music, holds the
line, and drops the 2D sounds for good.** `[exe]`, `anim/pause-sound.md` (the
mute 0x43A5F0 at 0x491FB0, the unmute 0x43A6D0 at 0x491F0F and 0x492166) and
`anim/ambience.md`:

- **Opening**: everything goes quiet first, and the pause's blip is heard
  alone (the mute before the blip, 0x491FB0, 0x491FC7). Every 2D effect —
  the distant guns, the birds, a run-out's bounce, any other unplaced sound —
  is cut for good (channels 12..23 released, 0x43A646..0x43A655). Every world
  sound is muted and plays on unheard: a loop goes on looping, a one-shot runs
  to its end (channels 0..11 set to 0, 0x43A61F..0x43A63C). A pig's or the
  sergeant's sentence stops dead, its place kept (0x43CFC0(1) at 0x43A69F),
  and the CD music pauses if it is playing (0x43C770, 0x43C6C0 at 0x43A6B7;
  the Steam install's `winmm.dll` ignores the pause, and that is the shim's,
  not the exe's). In a player's own turn the turn clock's tick stops, and play starts it over
  (0x4907F5, 0x4908E8; [battle-sound.md](battle-sound.md)).
- **While paused** no battle sound starts; MASTER, SFX and SPEECH play only the
  menu's blips, and a world sound set again stays silent (0x43C4B9..0x43C4C5).
  Switching SPEECH off throws the stopped sentence away, whoever was saying it,
  and switching it on again does not bring it back (0x4923EB..0x492406).
  `unit/speechOff.spec.ts`.
- **Closing**, by CONTINUE or the pause button: the sentence carries on from
  the syllable it stopped at (0x43CFC0(0) at 0x43A754) — a pig's at the
  MASTER of now, being re-placed every step, the sergeant's and the
  instructor's at the level they began with (0x43D060). The music plays on
  from where it paused to the end of its piece (0x43C6D0). A world sound still
  playing is given back the volume it kept (0x43A6F8..0x43A70E), its missed
  stretch gone; a one-shot that ended does not return, and nothing the
  opening cut comes back. One riding nothing comes back at its volume before
  the fall-off, louder than it went, to its end: an exe defect
  ([exe-fixes.md](exe-fixes.md)).
- **ABORT** gives nothing back (no unmute, 0x492289..0x4922DE); the loss's
  results page starts Track02 as it always does.
- **CONTINUE and ABORT's YES click once each**: CONTINUE after the unmute
  (0x4921B5), YES in its own arm (0x4922A7). `unit/battleLeft.spec.ts`.
- **The network game's pause button** touches no sound (0x49208E). The network
  game is not built.

The mixer's one `AudioContext` is never suspended: `audio/ears.ts` (`mute`,
`unmute`) does the channels, `audio/holdable.ts` the line and the CD, and
`ui/battle/pause.ts` the wiring. Spec `unit/pauseSound.spec.ts`, and
`e2e/002/pause.spec.ts` for the sound playing on under the pause.

**MASTER, SFX and SPEECH are the sound engine's own, shown and written
there.** `[exe]`, `army/header-fields.md` § +0x08..+0x0D:

- **A battle's start sets them from the army** (0x4307B0 at 0x47E2B2): MASTER
  and SFX ten times the army's levels, SPEECH its VOICES, whatever the last
  battle or menu left (0x4307D6..0x4307FD, 0x430816..0x430826); in a network
  battle the first player's army sets them on every machine. The pause
  opens on what the engine holds, and a step writes the engine at once
  (`frontend/escape-and-pause.md`).
- **A battle's end puts them back into the army** (0x430A40 at 0x47E5A3), so
  SPEECH switched off in one battle is off in the next, and on VOLUME CONTROL.
- **A NETWORK battle starts with SPEECH off at every machine**, whatever its
  army holds, and the panel there cannot switch it on:
  [network-battle.md](network-battle.md) § The sound.

`audio/armySound.ts`, `audio/pauseLevels.ts`; spec `unit/armySound.spec.ts`.

**ALT-TAB IS NOT A PAUSE: the battle runs on, and every sound but the music
goes silent and plays on.** `[exe]`, `library/window-focus.md`
(senyaak/pigs-disasm#648):

- **The battle does not stop.** The original runs full screen, and leaving it
  minimises its window; the window procedure's only answer is to clear one
  byte of the host (0x47EA4D). The battle reads that byte only in a mode it
  never enters (0x47F9F1), so behind the desktop it steps, draws, counts the
  turn clock and plays the computer's turns at its usual 25 steps a second.
  Coming back, it is wherever it got to: nothing resumes, because nothing
  stopped. A game of more than one machine is the same — nothing on that
  path asks whether the game is networked. Here, `src/main/index.ts` turns
  Chromium's background throttling off for every window, which would
  otherwise stop the frames, and with them the battle, of a window nobody can
  see. A MINIMISED window still gets only about three frames a second
  (measured for #121 with the window minimised from the main process: 145 a
  second shown, 3 minimised), so `three/scene.ts` runs a frame on a timer
  whenever none has come for longer than the exe's own 40 ms;
  `e2e/002/alt-tab.spec.ts` pins the turn clock's pace while minimised.
- **The sound goes silent, and that is Windows', not the game's.** No
  DirectSound buffer the exe makes asks for global focus — a sample's flags
  are 0x100EA (0x43E15F), a streamed speech line's 0x100E0 (0x43D650) — so
  while the game is not the foreground window, DirectSound silences every
  effect, the ambience and every spoken line, the sergeant's included. They
  keep PLAYING, unheard, and on return each is heard from where it has got
  to. `audio/focus.ts` follows the window's focus and holds a FOCUS gain at
  zero meanwhile: the bank's effects and speech pass through it
  (`audio/mixer.ts`), and so does the pause menu's click
  (`audio/menuClick.ts`). A gain and not a suspend, because a suspended
  context stops its clock and would bring every line back from where it was
  cut.
- **The music stays audible.** It is an MCI CD play (`anim/cd-music.md`),
  which DirectSound's focus does not reach, so its path in the mix does not
  pass through the focus gain.

This replaces the `[play]` report this subject was opened on, that the
battle stood still on alt-tab while the sergeant talked on: that was the
remake's window being throttled, not the original. What is not built yet:

- the menus dead after a minimise, an exe defect
  ([exe-fixes.md](exe-fixes.md)): senyaak/pigs-of-worldwar#955;
- every other program's window disabled while the game runs (the window's
  creation, `library/window-focus.md` § How alt-tab reaches the game):
  senyaak/pigs-of-worldwar#956;
- what the picture is on return (senyaak/pigs-disasm#848) and a film's
  soundtrack on alt-tab, which is Bink's own DirectSound (senyaak/pigs-disasm#850).

**ABORT is a LOSS, and there is no MISSION ABORTED screen.** gtext 189 carries
those words and nothing in the executable reads it; the exe writes −2 into the
outcome word and falls into the same debrief call the ordinary end takes, and
that page only ever asks `outcome == 0`. So the pause's ABORT leaves with the
`lost` verdict and lands on the loss debrief — SPACE RETRY, ESCAPE EDIT SQUAD
— while `aborted` keeps meaning the TOOLBAR's walk-out, which is the remake's
own button and has no original to be faithful to. The training ground is the
exception: the level runner jumps past the debrief for map 10 before it asks
how the battle ended, so an abort there lands on the squad screen with
nothing settled ([debrief.md](debrief.md); `debrief/notes.md` § Position 0,
0x47E61F, 0x47E7DC).

**The abort row is ABORT MISSION in a game of one player and ABORT SKIRMISH in
any other.** `[exe]` the draw switches on `[0x5206F0] == 1` (0x45B061,
`frontend/escape-and-pause.md`): gtext 179 or 180, one row with two names. A
MULTI-PLAYER battle is for two, so its pause reads ABORT SKIRMISH.
`rowLabel` in `lib/game/pauseMenu.ts`; spec `unit/twoPlayerBattle.spec.ts`.

**A battle does not step until it is SHOWN.** The scene is built when
`battle.open()` resolves, which is exactly when the briefing's loading bar
fills — so `three/battle.ts` takes a `running` predicate and the frame is a
no-op until the battle is the view. Without it the five-second drop-in runs
under the loading screen and a player who reads the briefing lands before
looking at it.

- `[exe]` **The PAUSE menu is printed in `FETEXT\small`, the battle's
  way.** Every line of 0x45A9B0 — title, rows, the confirm and the volume
  bars — goes through the text object at `[0x51BA54]`, thirty-nine times,
  and the big one at `[0x51BA58]` not once (`frontend/escape-and-pause.md`).
  The flag that picks the frontend's pipeline is clear in a mission, so the
  letters carry no tracking, a space advances 8, and every glyph is drawn
  twice its height: SMALL's 12 stands 24 (`afDrawText`, dll 0x1000DFB6,
  `text/notes.md`). A volume's bar, written 0x19 under its row, sits one
  pixel under the row's 24, and the bar's twenty `I ` cells of 12 make it
  exactly 240 across a panel of 260. `ui/pauseMenu.ts`; spec
  `e2e/002/pause.spec.ts`.
- `[exe]` **A volume's bar shows no level.** The exe writes the red fill
  first and the full track over it at the same point (0x45AE57, 0x45B0BF;
  the unlit rows 0x45B16C, 0x45B232; `frontend/escape-and-pause.md` § The
  bar's two passes and their colours), so every bar reads twenty ticks in
  its row's colour whatever the volume. A defect of the exe, built as it is:
  `barPasses` in `lib/game/pauseMenu.ts`; specs `unit/pauseMenu.spec.ts`,
  `e2e/002/pause.spec.ts`. The fix is the patch `pauseBar`, switched off
  ([exe-fixes.md](exe-fixes.md)).
