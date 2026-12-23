// The CD: one track at a time, at a level, from `MUSIC/TrackNN.ogg`.
//
// The install ships `MUSIC/Track02.ogg`..`Track32.ogg` — 31 Ogg Vorbis files,
// stereo 44100, which Chromium decodes without help — and the game reaches
// them through a CD: `warhogs_.exe` sends MCI `cdaudio` commands, and the
// install's own `winmm.dll` (a MinGW shim, not Microsoft's) turns a track
// number into `MUSIC\Track%02d.ogg`. So the disc the manual tells you to leave
// in the drive is a folder, and nothing here needs a decoder of our own.
//
// **One play is one track.** The exe's play 0x43C5F0(from, to) asks MCI for
// the start of track `from` up to the start of track `to`, and an MCI play
// stops at its `to`: (n, n+1) is track n alone, to its end
// (`anim/cd-music.md` § The range, 0x45FB10). Every play stops what was
// playing first (0x43C5FC..0x43C605). The Steam shim plays one track more
// (the same note, § The Steam build's `winmm.dll`); the exe is the spec.
//
// What asks for which track, and how loud, is the callers' business: the
// battle's clips (audio/music.ts) and the front end's piece
// (audio/frontMusic.ts). This only fetches, decodes, starts and stops.
//
// **The level is set with the play**, 0x43C720 right after 0x45FB10, so a play
// asked for stops the old track and sets the new level at once, and whatever
// moves the level while the file still loads is what the track starts at.
//
// Nothing here throws. An install with no MUSIC folder is a quiet one, which
// is the same rule the sample bank keeps.

import { playHoldable } from './holdable'
import type { Holdable } from './holdable'
import type { EngineLevels } from '../../../lib/game/volumeControl'
import { context, musicOut, setMusicVolume, wakeAudio } from './mixer'
import { reportFailure } from '../failures/report'

/** A CD track's number: the install's disc is tracks 2..32
 * (`anim/cd-music.md`, `tracks`). */
export type CdTrack = number
/** A level on the exe's 0..100 scale (0x43C720 clamps to it). */
export type CdLevel = number

/** Which file a CD track is: the shim's `%s\Track%02d.ogg`. */
export const trackFile = (track: CdTrack): string => `MUSIC/Track${String(Math.trunc(track)).padStart(2, '0')}.ogg`

export interface CdPlayer {
  /** Stop what plays, then play `track` to its end at `level` (0..100), under
   * the engine's MASTER of now or the one given. Settles once the track has
   * started or been given up, not at its end. */
  play(track: CdTrack, level: CdLevel, master?: EngineLevels['master']): Promise<void>
  /** Cut the track, or the one still loading — a paused one included. */
  stop(): void
  /**
   * The pause opens: a track playing pauses where it is, and one still loading
   * starts paused. Only a playing CD is paused, and only that one is marked to
   * go on (the CD test 0x43C770, `[mgr+0x134]` = 1 and `MCI_PAUSE` at
   * 0x43A6A6..0x43A6B7; `anim/pause-sound.md` § The CD).
   */
  pause(): void
  /** The pause closes: the track it paused plays on from where it paused to
   * its end (0x43C6D0 at 0x43A764, `MCI_PLAY` to the old end with no
   * `MCI_FROM`). */
  resume(): void
  /** The track asked for and not yet ended or stopped — loading included. */
  asked(): CdTrack | null
  /** The track actually sounding, or null. */
  sounding(): CdTrack | null
  dispose(): void
}

export function createCdPlayer(): CdPlayer {
  const buffers = new Map<CdTrack, AudioBuffer | null>()
  let source: Holdable | null = null
  let sounding: CdTrack | null = null
  /** The play last asked for; a load that lands after a newer ask or a stop
   * starts nothing. */
  let wanted: { track: CdTrack } | null = null
  let disposed = false
  /** `[mgr+0x134]`: the pause paused the track, and it is the pause's to go on. */
  let paused = false

  const cut = (): void => {
    const going = source
    source = null
    sounding = null
    if (going) going.stop()
  }

  const fetch = async (track: CdTrack): Promise<void> => {
    if (buffers.has(track)) return
    const file = await window.api.loadSound(trackFile(track))
    if (!file.ok) {
      reportFailure(`loading the music track ${track}`, file.error)
      buffers.set(track, null)
      return
    }
    const ctx = context()
    if (!ctx || disposed) return
    try {
      // decodeAudioData detaches the buffer it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      buffers.set(track, await ctx.decodeAudioData(bytes.buffer as ArrayBuffer))
    } catch (error) {
      reportFailure(`decoding the music track ${track}`, error)
      buffers.set(track, null)
    }
  }

  const start = (ask: { track: CdTrack }): void => {
    if (wanted !== ask || disposed) return
    const ctx = context()
    const buffer = buffers.get(ask.track)
    // A track that will not load is simply a quiet cue.
    if (!ctx || !buffer) {
      wanted = null
      return
    }
    // Chromium keeps the context suspended until the page has been clicked.
    wakeAudio()
    const going: Holdable = playHoldable(
      ctx,
      buffer,
      musicOut() ?? ctx.destination,
      () => {
        if (source !== going) return
        source = null
        sounding = null
        if (wanted === ask) wanted = null
        // …and NOTHING follows it: a play is one track. Whoever wants it again
        // asks again.
      },
      paused
    )
    source = going
    sounding = ask.track
  }

  return {
    play(track, level, master) {
      if (disposed) return Promise.resolve()
      const ask = { track: Math.trunc(track) }
      wanted = ask
      cut()
      setMusicVolume(level, master)
      if (!buffers.has(ask.track)) return fetch(ask.track).then(() => start(ask))
      start(ask)
      return Promise.resolve()
    },
    stop() {
      wanted = null
      paused = false
      cut()
    },
    pause() {
      // A CD that is not playing is left alone, and not marked.
      if (wanted === null) return
      paused = true
      if (source) source.hold()
    },
    resume() {
      if (!paused) return
      paused = false
      if (source) source.resume()
    },
    asked: () => (wanted === null ? null : wanted.track),
    sounding: () => sounding,
    dispose() {
      disposed = true
      wanted = null
      cut()
      buffers.clear()
    }
  }
}
