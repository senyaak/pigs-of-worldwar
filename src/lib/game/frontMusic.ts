// THE FRONT END'S MUSIC — Track02, the 171-second piece, on the menus and the
// debrief (`anim/cd-music.md` § Every play; the keeper's counter,
// `scale/frontend-frame-rate.md`).
//
// Four things ask for it, each the exe's one play 0x43C5F0(2, 3), which is
// Track02 alone (the range stops at the start of track 3):
//
// - the front end opening — at the launch, under the title screen, and back
//   from every battle: 0x426D36 in the front end's main 0x426CE0, then the
//   level 60 (0x426D43). It plays on a sound engine built the moment before
//   (0x426D1E), which is handed the menus' levels only after it (0x426E2F,
//   0x426E86): that piece is at full MASTER, whatever the army's is;
// - the keeper in the menus' loop, which counts one pass a menu frame in
//   `[0x51A5D0]` (0x427502). From 100 on (0x427508), a pass on which no track
//   plays (0x43C770) and no speech line is up (0x43BB10) stops and closes the
//   disc (0x427536, 0x43C680). At 200 (0x42753B) the count goes back to 0
//   (0x42754D) and, again only with no track and no line, the piece plays
//   anew at 60 (0x427575..0x427595). So a piece that ended comes back within
//   200 menu frames, and a sergeant's line holds it off until he is done;
// - the single-player debrief page 0x4845E0, on every entry, won or lost
//   (0x48491F), at the play's own 100 (0x43C655..0x43C657);
// - nothing else: the front end's exit frees the sound manager, whose
//   destructor stops and closes the disc (0x426CA0 at 0x42732C/0x427350;
//   0x439A25..0x439A33). After the debrief the battle's manager is freed the
//   same way (0x47E6DA), past the newspaper (0x47E68E), so the debrief's piece
//   plays on under the paper and stops after it.
//
// The counter is a global the launch starts at 0 and only the keeper writes
// (`refs 51A5D0`: 0x427503, 0x42750C, 0x42753D, 0x42754F), so it carries over
// from one visit of the menus to the next. The keeper runs only in the menus'
// loop 0x427380, not on the title screen, which the front end's main calls
// before it (0x427299).

/** The front end's track: Track02 (0x426D30, 0x427586, 0x48491D push 2). */
export const FRONT_TRACK = 2
/** Its level on the menus: 60 (0x426D41, 0x427575, 0x427593 push 0x3C). */
export const FRONT_LEVEL = 60
/** Its level on the debrief: the play's own 100 — no level set follows
 * 0x48491F (0x43C655..0x43C657). */
export const DEBRIEF_LEVEL = 100
/** From this pass on, a silent disc is stopped and closed (0x427508, `cmp eax, 0x64`). */
export const KEEPER_CLOSE = 100
/** At this pass the count restarts and a silent disc plays anew (0x42753B, `cmp …, 0xc8`). */
export const KEEPER_RESTART = 200

/** Where the player stands, as the front end's music sees it. */
export enum MusicStage {
  /** A front-end record: a menu, the squad, a box over them. The keeper runs. */
  Record = 'record',
  /** The title screen, inside the front end's main before its loop. */
  Title = 'title',
  /** The single-player debrief page. */
  Debrief = 'debrief',
  /** The newspaper after a campaign win, before the battle's manager goes. */
  Paper = 'paper',
  /** The battle itself. */
  Battle = 'battle',
  /** What stands on the battle's own sound manager once the battle is left: the
   * load screen over its last frame and the page after a skirmish. */
  AfterBattle = 'afterBattle',
  /** Anywhere else: a film, any other load screen, the map chain. */
  Elsewhere = 'elsewhere'
}

/** What one arrival or pass asks of the disc. */
export enum MusicAct {
  None = 'none',
  /** Stop and close: what plays, if anything, is cut. */
  Stop = 'stop',
  /** Play the front end's track (which stops what played first). */
  Play = 'play'
}

export type MusicCue =
  | { act: MusicAct.None | MusicAct.Stop }
  | {
      act: MusicAct.Play
      track: typeof FRONT_TRACK
      level: typeof FRONT_LEVEL | typeof DEBRIEF_LEVEL
      /** Played on an engine just built, at the MASTER it is built with
       * (`BUILT_LEVELS`), and not at the one the engine is at. */
      newEngine: boolean
    }

const inFrontEnd = (stage: MusicStage | null): boolean =>
  stage === MusicStage.Record || stage === MusicStage.Title

/** What arriving at `to` from `from` (null at the app's start) does to the music. */
export function cueOnArrival(from: MusicStage | null, to: MusicStage): MusicCue {
  switch (to) {
    case MusicStage.Record:
    case MusicStage.Title:
      // The front end's main opening plays it; moving inside the front end
      // leaves it be.
      return inFrontEnd(from)
        ? { act: MusicAct.None }
        : { act: MusicAct.Play, track: FRONT_TRACK, level: FRONT_LEVEL, newEngine: true }
    case MusicStage.Debrief:
      return { act: MusicAct.Play, track: FRONT_TRACK, level: DEBRIEF_LEVEL, newEngine: false }
    case MusicStage.Paper:
      // The paper is drawn before the battle's manager is freed (0x47E68E,
      // 0x47E6DA): the debrief's piece plays on under it.
      return from === MusicStage.Debrief ? { act: MusicAct.None } : { act: MusicAct.Stop }
    case MusicStage.Battle:
    case MusicStage.AfterBattle:
    case MusicStage.Elsewhere:
      return { act: MusicAct.Stop }
  }
}

/**
 * Whether arriving at `to` is the end of the music a battle left behind it.
 * Leaving a battle stops its effects and its lines (0x43C430 at 0x47E466,
 * 0x43C5A0 at 0x47E471) and leaves the disc alone: a piece still playing, the
 * won battle's or a turn's, goes on over the load screen and a skirmish's page.
 * The debrief's own play stops it (0x43C605 in 0x48491F's), and with no debrief
 * the battle's sound manager does as it is freed, ahead of whatever comes next
 * (0x439A25..0x439A33 at 0x47E6DA).
 */
export const endsBattleMusic = (to: MusicStage): boolean => to !== MusicStage.Battle && to !== MusicStage.AfterBattle

/** One pass of the keeper. `quiet` is "no track plays and no speech line is up". */
export function keeperPass(count: number, quiet: boolean): { count: number; cue: MusicCue } {
  const next = count + 1
  if (next >= KEEPER_RESTART) {
    return {
      count: 0,
      cue: quiet
        ? { act: MusicAct.Play, track: FRONT_TRACK, level: FRONT_LEVEL, newEngine: false }
        : { act: MusicAct.None }
    }
  }
  return { count: next, cue: next >= KEEPER_CLOSE && quiet ? { act: MusicAct.Stop } : { act: MusicAct.None } }
}
