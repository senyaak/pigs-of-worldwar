// The level's music: which CD track a battle asks for, and when.
//
// The disc itself — one track a play, fetched from `MUSIC/TrackNN.ogg` — is
// audio/cdPlayer.ts. This is the battle's half: the clips and the turn.
//
// **What the exe asks for is a CLIP, 0..29.** `Sound::PlayMusicClip`
// (0x43b4c0) clamps anything from 30 up to 29 — with a complaint of its own,
// "ERROR:Music clip requested is out of range" at 0x4c2ab4, which is what
// names the function — and turns the clip into the MCI pair `(clip + 3,
// clip + 4)`, a play-from/play-to over ONE track. So clip N is `Track{N+3}`,
// which lands the thirty clips exactly on Track03..Track32 and leaves Track02,
// the only long piece in the folder at 171 seconds, to the front end.
//
// ## A SET of four, and the turn is what steps it
//
// The three level sites (0x48fc43, 0x490dd5, 0x491240) all build the clip the
// same way, and 0x491240 is the one that says WHEN — it sits in mode 4, the
// "START OF TURN" card, and plays only when the acting side's kind is 2, THE
// COMPUTER's (0x491205/0x491208, 0x490d9a/0x490d9d, 0x48fc0f/0x48fc12;
// `army/team-kind.md`: 0 the local human, 1 a remote one, 2 the computer).
// A human's turn opens on its pig's line and no music. It takes the acting pig
// (0x491222), a counter of the acting side's that runs 0..3 (0x491227) and
// the pig's SET (0x49122e), and plays clip `counter + 4·set` at volume 70
// (0x491234..0x491240); then the counter steps, wrapping from 3 back to 0
// (0x49124b..0x49125b). The notes: speech/pigs.md § The MUSIC is the same
// byte, anim/cd-music.md § Every play.
//
// So a side owns FOUR clips and walks them in order, **one a turn**, and only
// on the computer's turns (`turnMusic`). It does not loop and it is not re-triggered
// when a track runs out: a thirteen-second sting at the top of the turn, then
// quiet. That is why the folder's short pieces are short.
//
// The set is the acting PIG's and not the side's: `[pig+0x1e9]`, the LANGUAGE
// byte its voice speaks by (`speech/pigs.md`, audio/pigVoice.ts), which is the
// skin of the nation its name comes from (lib/game/game.ts, `Pig.origin`). The
// two differ on a Team Lard side alone: each of its pigs brings its own set to
// the side's one counter.
//
// Nothing here throws. An install with no MUSIC folder is a quiet one, which
// is the same rule the sample bank keeps.

import { createCdPlayer, trackFile } from './cdPlayer'
import type { CdLevel } from './cdPlayer'
import type { BattleEvent } from '../../../lib/game/events'
import { skinOf } from '../../../lib/game/nations'

type TurnBegan = Extract<BattleEvent, { kind: 'turnBegan' }>

/** Clips 0..29 — the exe's own clamp (0x43b4c0). */
export const MUSIC_CLIPS = 30
/** How many clips a side's set holds, and how far its counter counts. */
export const SET_SIZE = 4
/**
 * The volume the exe pushes at every sting's site (`push 0x46`), on the
 * same 0..100 scale its speech calls use — so the track sits well under the
 * effects rather than level with them.
 */
export const MUSIC_VOLUME = 0x46

/** Which file a clip is. Pure, and the exe's own arithmetic. */
export const trackFor = (clip: number): string => trackFile(Math.max(0, Math.min(MUSIC_CLIPS - 1, clip)) + 3)

/**
 * Which SET this SKIN plays: the byte the exe multiplies by four is the pig's
 * LANGUAGE, written at the roster roll as `Team::SkinOf(nation)` (0x482520
 * tail, 0x48264c; `speech/pigs.md`). So the sets run in SKIN order — British
 * Track03-06, American 07-10, French 11-14, German 15-18, Russian 19-22,
 * Japanese 23-26 — and set 6 (Track27-30) is never a pig's, no name coming
 * from Team Lard: it is the EVENT sting (`rand&3 + 24` as a generated level opens and on
 * reinforcements, 0x496c25/0x49742f). Wrapped so no ask reaches past the
 * thirty clips.
 */
export const setFor = (skin: number): number =>
  Math.max(0, Math.trunc(skin)) % Math.floor(MUSIC_CLIPS / SET_SIZE)

/**
 * Whose four a turn's opening steps — the acting side, whose counter it is, and
 * the acting pig's own skin of origin, which picks the set (0x49122E) — or null
 * on a HUMAN's turn, which plays no music. The exe's three sites play only when
 * the acting side answers 2, the computer's kind (`speech/pigs.md` § The MUSIC,
 * 0x491208, 0x490D9D, 0x48FC12; `army/team-kind.md`).
 */
export function turnMusic(
  turn: Pick<TurnBegan, 'player' | 'computer' | 'origin'>
): { side: TurnBegan['player']; skin: number } | null {
  if (!turn.computer) return null
  return { side: turn.player, skin: skinOf(turn.origin) }
}

/**
 * The EVENT set — clips 24..27, i.e. Track27..Track30, the seventh set that
 * no side owns. The exe rolls one with `rand()&3 + 24` at exactly two sites:
 * a battle's opening (0x496c25) and hidden REINFORCEMENTS falling
 * due (0x49742f). `speech/pigs.md`, 2026-08-24.
 */
export const EVENT_SET = 6
export const eventClip = (roll: number): number =>
  EVENT_SET * SET_SIZE + Math.min(SET_SIZE - 1, Math.max(0, Math.floor(roll * SET_SIZE)))

/**
 * The END OF MISSION clip — 28, i.e. **Track31**, played at 0x48fb08 where
 * the training ground plays the sergeant instead. Clip 29 (Track32) has no
 * caller anywhere in the image.
 */
export const END_CLIP = 28
/** …and how loud: `push 0x50` at 0x48FB04, where every sting pushes
 * `MUSIC_VOLUME`. */
export const END_VOLUME = 0x50

export interface Music {
  /**
   * A turn has begun for this side: play the next of its four. `skin` picks
   * the SET (`setFor`); absent, the side's own index stands in — the old
   * stand-in, kept so the console's bare `pow.music.turn(n)` still sounds.
   *
   * The exe plays the counter's clip and THEN steps it, so a side's first turn
   * opens on the first of its set.
   */
  turn(side: number, skin?: number): void
  /** Play one clip and stop at its end, at `level` (0..100) — the stings'
   * unless it says another. */
  play(clip: number, level?: CdLevel): void
  /** Cut the track. */
  stop(): void
  /** The pause opens: the track playing pauses (0x43C6C0 at 0x43A6B7;
   * audio/cdPlayer.ts). */
  pause(): void
  /** The pause closes: the track it paused plays on to its end (0x43C6D0 at
   * 0x43A764). */
  resume(): void
  /** Which clip is sounding — a paused one included — or null. */
  playing(): number | null
  /** Every clip started, in order: the only way a spec can hear this. */
  played(): number[]
  /** Settles once the clip last asked for has started or been given up
   * (audio/cdPlayer.ts, `play`); at once when none has been. */
  started(): Promise<void>
  dispose(): void
}

export function createMusic(): Music {
  const cd = createCdPlayer()
  const heard: number[] = []
  /** `[game+0x106]`, one a side: which of the four is up next. */
  const counters = new Map<number, number>()
  let disposed = false
  let started: Promise<void> = Promise.resolve()

  // A track that will not load is simply a quiet turn: the next one steps
  // the counter on regardless, exactly as a played one would. And NOTHING
  // follows a finished one: the exe does not chase it with the next, the turn
  // is what asks for music, and the rest of a turn is quiet.
  const play = (clip: number, level: CdLevel = MUSIC_VOLUME): void => {
    if (disposed) return
    const wanted = Math.max(0, Math.min(MUSIC_CLIPS - 1, Math.trunc(clip)))
    heard.push(wanted)
    started = cd.play(wanted + 3, level)
  }

  return {
    turn(side, skin) {
      const at = counters.get(side) ?? 0
      counters.set(side, (at + 1) % SET_SIZE)
      play(setFor(skin ?? side) * SET_SIZE + at)
    },
    play,
    stop: () => cd.stop(),
    pause: () => cd.pause(),
    resume: () => cd.resume(),
    playing: () => {
      const track = cd.sounding()
      return track === null ? null : track - 3
    },
    played: () => [...heard],
    started: () => started,
    dispose() {
      disposed = true
      cd.dispose()
    }
  }
}
