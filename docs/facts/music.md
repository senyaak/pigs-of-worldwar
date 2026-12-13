# Music: the CD, and the front end's Track02

The music is CD audio: the exe plays a range of tracks through MCI, and the
Steam install's `winmm.dll` reads the disc from `MUSIC/TrackNN.ogg`. Which
clip a battle plays on a computer's turn is in
[pig-voices.md](pig-voices.md) § A human's turn opens on its pig's line; this
file holds the disc itself and the front end's piece.

## The disc plays one track a cue

- **A play is one track, played once to its end, at the level the cue
  carries; every play first stops what was playing.** The exe's play asks for
  the start of track `from` up to the start of track `to`, and MCI stops at
  `to`, so the front end's (2, 3) is Track02 alone and a battle clip's
  (clip + 3, clip + 4) is one sting. A level is on the exe's 0..100 scale,
  under MASTER; there is no music slider. `[exe]` `anim/cd-music.md` § One
  play, § The range, § The level; 0x43C5F0, 0x45FB10, 0x43C720. Code:
  `src/renderer/src/audio/cdPlayer.ts`.
- **The Steam shim plays one track more** (2..3 is Track02 then Track03), always
  at full level. The remake follows the exe, not the shim. `[exe]`
  `anim/cd-music.md` § The Steam build's `winmm.dll`.

## Track02 on the menus and the debrief

- **The front end opening plays Track02 at 60**: at the launch, where it is
  already playing under the title screen, and back from every battle. Moving
  between the menus does not restart it. `[exe]` `anim/cd-music.md` § Every
  play, 0x426D36, 0x426D43; `frontend/title-screen.md`, 0x427299.
- **On the menus a keeper brings it back.** It counts one pass a menu frame,
  one per display refresh. At every 200th pass it starts the count again and,
  if no track plays and no speech line is up, plays Track02 at 60 again. From
  the 100th pass on, a pass with no track and no line stops and closes the
  disc, which cuts nothing. So a finished piece comes back within 200 menu
  frames (3.3 s at 60 Hz). A sergeant's line holds it off until he is done.
  The count is kept between visits to the menus, and the title screen does
  not count. `[exe]` `anim/cd-music.md` § The keeper;
  `scale/frontend-frame-rate.md`; `frontend/help-box.md` § The hint;
  0x427502..0x427595. Code: `keeperPass` in `src/lib/game/frontMusic.ts`,
  run each animation frame by `src/renderer/src/audio/frontMusic.ts`; the
  line it waits on is the sergeant's (`audio/sarge.ts`).
- **The debrief page plays Track02 again on every entry, won or lost, at
  100.** It plays on under the newspaper after a campaign win, and stops when
  the battle's sound manager is freed after the page and the paper, before
  the films and the load picture. `[exe]` `anim/cd-music.md` § Every play,
  0x48491F; `pigmap/notes.md` § The NEWSPAPER, 0x47E68E; 0x439A20 at 0x47E6DA.
- **Leaving the front end stops it**, for a mission's load screen, a film or
  a battle: the front end's exit frees its sound manager, whose destructor
  stops and closes the disc. The battle's own music is a separate player.
  `[exe]` `anim/unbanked-sounds.md`, 0x426CA0; `anim/cd-music.md` § The level,
  0x439A25..0x439A33. Code: `cueOnArrival` in `src/lib/game/frontMusic.ts`,
  called by `show` in `src/renderer/src/main.ts` for each view.
- Specs: `unit/frontMusic.spec.ts`; end to end in
  `e2e/002/front-music.spec.ts`.
- `[gap]` **The squad screen's promotion hint is not built.** It stops the
  music and the sergeant speaks `SGEN2201`. The keeper already waits for his
  line and brings the piece back after it. `frontend/help-box.md` § The hint,
  0x42CD4A, 0x42CD5E.
- `[gap]` **MASTER moved on the VOLUME screen does not put the piece at
  100.** In the exe the playing piece then plays at full × MASTER until the
  keeper next restarts it. `anim/cd-music.md` § The level, 0x42B451.
