# Music: the CD, the end of a battle, and the front end's Track02

The music is CD audio: the exe plays a range of tracks through MCI, and the
Steam install's `winmm.dll` reads the disc from `MUSIC/TrackNN.ogg`. Which
clip a battle plays on a computer's turn is in
[pig-voices.md](pig-voices.md) § A human's turn opens on its pig's line; this
file holds the disc itself, the end of a battle and the front end's piece.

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

## The end of a battle: Track31 for a win, silence for the rest

- **A won battle plays Track31 at 80**, where a computer's sting plays at 70.
  The training ground won plays no track: the sergeant signs off instead.
  `[exe]` `anim/cd-music.md` § Every play, 0x48FB04, 0x48FB08;
  `speech/pigs.md` § The MUSIC, 0x48FA81.
- **Every other end stops the music and plays nothing**: the battle lost, a
  game of several players with nobody left, and a target score reached. The
  exe plays the range from track 2 to track 2, which is empty, and every play
  first stops what was playing. The Steam shim plays Track02 there; the remake
  follows the exe. `[exe]` `anim/cd-music.md` § Every play, § The Steam
  build's `winmm.dll`; `turns/notes.md` § THE GAME ENDS AT THE HANDOVER;
  0x48F9D8, 0x48FA6F, 0x43C605.
- **In a game of several players a human side left alone is a win, whichever
  it is**, so Track31 plays for the second side as for the first; a computer
  side left alone is the loss, end code 2, and the music stops. `[exe]`
  `turns/game-over-counters.md`, 0x49676F..0x496784, 0x49675F..0x49676E. Code: `endCodeOf` in
  `src/lib/game/endOfGame.ts`, on the `missionOver` event, heard by
  `src/renderer/src/audio/battleSound.ts`; `unit/endMusic.spec.ts`.
- `[exe]` **A death match ended on its target score is code 1, and silent**
  (0x4966EA..0x49672C; [death-match.md](death-match.md)).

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
- **The squad screen's promotion hint stops the music** and the sergeant
  speaks over the silence; the keeper brings the piece back after his line.
  `[exe]` `frontend/help-box.md` § The hint, 0x42CD4A
  ([sergeant-promotion-hint.md](sergeant-promotion-hint.md)).
- `[gap]` **MASTER moved on the VOLUME screen does not put the piece at
  100.** In the exe the playing piece then plays at full × MASTER until the
  keeper next restarts it. `anim/cd-music.md` § The level, 0x42B451;
  senyaak/pigs-of-worldwar#879.
- `[gap]` **The front end's first Track02 is played before MASTER is set.** The
  exe plays it on a sound manager just built, at MASTER 100 (0x4398FD,
  0x426D36..0x426D43), and hands the engine the menus' MASTER after it
  (0x426E2F, 0x426E86), which a playing piece does not follow: it is louder
  than the keeper's later ones. Here the piece follows MASTER at once.
  `anim/cd-music.md` § The level; senyaak/pigs-of-worldwar#879.
