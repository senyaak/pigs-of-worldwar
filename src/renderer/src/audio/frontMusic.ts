// The front end's music on the disc: Track02 on the menus and the debrief,
// kept going by the menus' keeper. The rules — what each arrival asks, what a
// pass of the keeper does — are lib/game/frontMusic.ts; this turns them into
// plays on its own CD player and runs the keeper once a frame while a
// front-end record is up. The menus run one frame a display refresh
// (`scale/frontend-frame-rate.md`), which is what an animation frame is.
//
// The battle's music is its own (audio/music.ts): arriving at a battle stops
// this one, as the front end's exit stops the disc (0x439A25..0x439A33).

import { createCdPlayer } from './cdPlayer'
import type { CdLevel, CdTrack } from './cdPlayer'
import { MusicAct, MusicStage, cueOnArrival, keeperPass } from '../../../lib/game/frontMusic'
import type { MusicCue } from '../../../lib/game/frontMusic'
import { BUILT_LEVELS } from '../../../lib/game/volumeControl'

export interface FrontMusic {
  /** The player has arrived at `stage`. */
  arrive(stage: MusicStage): void
  /** Stop and close the disc where it stands (0x43C680). The keeper brings
   * the piece back (`keeperPass`). */
  stop(): void
  /** Every play asked, in order: a spec's only ear on this. */
  played(): { track: CdTrack; level: CdLevel }[]
  /** The track asked for and not yet ended or stopped, loading included. */
  asked(): CdTrack | null
  /** The track actually sounding: loaded, decoded and started. */
  sounding(): CdTrack | null
  /** The keeper's count, `[0x51A5D0]`. */
  count(): number
}

/** `speaking` is the exe's line test (0x43BB10): is a speech line up. */
export function createFrontMusic(speaking: () => boolean): FrontMusic {
  const cd = createCdPlayer()
  const heard: { track: CdTrack; level: CdLevel }[] = []
  let stage: MusicStage | null = null
  let count = 0
  let frame: number | null = null

  const apply = (cue: MusicCue): void => {
    if (cue.act === MusicAct.Stop) cd.stop()
    if (cue.act === MusicAct.Play) {
      heard.push({ track: cue.track, level: cue.level })
      if (cue.newEngine) cd.play(cue.track, cue.level, BUILT_LEVELS.master)
      else cd.play(cue.track, cue.level)
    }
  }

  const pass = (): void => {
    frame = null
    if (stage !== MusicStage.Record) return
    const step = keeperPass(count, cd.asked() === null && !speaking())
    count = step.count
    apply(step.cue)
    frame = requestAnimationFrame(pass)
  }

  return {
    arrive(to) {
      const from = stage
      stage = to
      apply(cueOnArrival(from, to))
      // The keeper is the menus' loop's: it runs on a record and nowhere else.
      if (to === MusicStage.Record && frame === null) frame = requestAnimationFrame(pass)
      if (to !== MusicStage.Record && frame !== null) {
        cancelAnimationFrame(frame)
        frame = null
      }
    },
    stop: () => cd.stop(),
    played: () => heard.map((one) => ({ ...one })),
    asked: () => cd.asked(),
    sounding: () => cd.sounding(),
    count: () => count
  }
}
