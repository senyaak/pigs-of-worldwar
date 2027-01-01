# Music: the CD, the opening and the end of a battle, and the front end's Track02

The music is CD audio: the exe plays a range of tracks through MCI, and the
Steam install's `winmm.dll` reads the disc from `MUSIC/TrackNN.ogg`. Which
clip a battle plays on a computer's turn is in
[pig-voices.md](pig-voices.md) § A human's turn opens on its pig's line; this
file holds the disc itself, a battle's opening and its end and the front end's piece.

## The disc plays one track a cue

- **A play is one track, played once to its end, at the level the cue
  carries; every play first stops what was playing.** The exe's play asks for
  the start of track `from` up to the start of track `to`, and MCI stops at
  `to`, so the front end's (2, 3) is Track02 alone and a battle clip's
  (clip + 3, clip + 4) is one sting. `[exe]` `anim/cd-music.md` § One play,
  § The range; 0x43C5F0, 0x45FB10. Code: `src/renderer/src/audio/cdPlayer.ts`.
- **A level is on the exe's 0..100 scale, with the MASTER of the moment it is
  set taken into it**, rounded toward zero; there is no music slider, and SFX
  and VOICES are not in it. A piece keeps the level it was given, so MASTER
  moved in the pause menu leaves the one playing as loud as it is, on the
  pause's close too, and the next cue is the first at the new MASTER. `[exe]`
  `anim/cd-music.md` § The level: 0x43C720, 0x43E060, and its ten callers, of
  which the pause has none (0x49245A and 0x492579 write the MASTER alone, and
  its close only plays the disc on, 0x43C6D0 at 0x43A764). Code:
  `setMusicVolume` in `src/renderer/src/audio/mixer.ts`.
- **MASTER moved on OPTIONS puts the playing piece at full × MASTER**, not at
  its cue's level, on every press of the row, one into a stop included; it
  stays there until the next play, on the menus the keeper's. `[exe]`
  0x42B40D..0x42B451, a defect of the exe
  ([exe-fixes.md](exe-fixes.md)). Code: `applyArmySound` in
  `src/renderer/src/audio/armySound.ts`.
- Specs of the level: `unit/musicLevel.spec.ts`.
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

## After the battle: the music plays on over its own pages

- `[exe]` **Leaving a battle stops its effects and its lines, and not its
  music.** The battle loop's exit releases the twenty-four channels (0x43C430 at
  0x47E466) and deletes every line (0x43C5A0 at 0x47E471), and asks nothing of
  the disc. So Track31, or a turn's sting still ringing, goes on over the load
  screen after the battle (0x47E588). `anim/ambience.md`, `anim/pause-sound.md`
  § Left by ABORT.
- `[exe]` **What ends it is the next play or the sound manager's end.** In the
  campaign the debrief's Track02 cuts it (0x43C605 in the play at 0x48491F).
  After a skirmish it plays on under the results page, and stops as the page is
  left: the manager is freed (0x47E6DA; 0x439A25..0x439A33) before the films,
  the front end and a RETRY's new battle. `anim/cd-music.md` § Every play.
- `[exe]` **An ABORT leaves silence**: the pause has paused the disc and nothing
  lets it go on (0x492289..0x4922DE).
- Code: `left` and `dispose` in `src/renderer/src/audio/battleSound.ts`,
  `endsBattleMusic` in `src/lib/game/frontMusic.ts`, asked by `show` in
  `src/renderer/src/main.ts`; `unit/battleLeft.spec.ts`.

## The opening of a battle: one event sting

- `[exe]` **Every battle off the training ground opens on one of the four event
  stings, Track27 to Track30, rolled, at 70, once a battle.** It starts with the
  battle's first step, while the squads come down, in a network battle too
  (0x496C0F..0x496C25, run at 0x48FCFF). `turns/pregame-card.md` § PLAY THIS
  LEVEL; `speech/pigs.md` § The MUSIC. A computer's turn that comes before it has
  rung out cuts it with its own sting, as every play does (0x43C605).
- `[exe]` **The training ground plays none**: the instructor's first line is said
  instead (0x496BC2..0x496BF7; [tutorial.md](tutorial.md)).
- `[exe]` **A RETRY opens on a sting again**, rolled anew: it builds the battle
  from the start, and the once is the battle's (0x48EFD2).
- `[exe]` **A generated level is silent under its card, and the sting waits for
  PLAY THIS LEVEL.** The card opens on the empty range 2..2, which stops what was
  playing (0x496C58); closing it runs the same opening (0x490B2D).
  [generated-level.md](generated-level.md) § The pregame card.
- Code: `src/lib/game/battle/opening.ts` says it (`battleOpened`),
  `src/renderer/src/audio/battleSound.ts` plays it; `unit/openingMusic.spec.ts`,
  `unit/pregameCard.spec.ts`.

## Track02 on the menus and the debrief

- **The front end opening plays Track02 at 60**: at the launch, where it is
  already playing under the title screen, and back from every battle. Moving
  between the menus does not restart it. `[exe]` `anim/cd-music.md` § Every
  play, 0x426D36, 0x426D43; `frontend/title-screen.md`, 0x427299.
- **That first piece is at full MASTER, whatever the army's is**, at the
  launch and after every battle: it is played on a sound engine just built, at
  MASTER 100, which is handed the menus' MASTER only after it
  ([menu.md](menu.md)). So it is louder than the keeper's later ones: 60
  against 48 at the program's start. `[exe]` `anim/cd-music.md` § The level; 0x426D1E,
  0x4398FD, 0x426D36..0x426D43, then 0x426E2F or 0x426E86. The front end sets
  the level to 100 as it ends as well (0x4272F4), but frees the disc right
  after (0x426CA0), so nothing of it is heard. Code: `newEngine` in
  `src/lib/game/frontMusic.ts`.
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
