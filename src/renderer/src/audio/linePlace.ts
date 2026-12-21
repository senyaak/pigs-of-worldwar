// WHERE A PIG'S LINE IS: a pig's spoken line is a sound placed in the world
// and tied to the pig — `speech/pig-line-placing.md`. It starts faded by the
// pig's distance from the camera and panned by its bearing (the positional
// line player 0x43BD70, 0x43C0F8..0x43C1F1), and every battle step the
// manager's update places it again from where the pig and the camera then
// stand (the re-placer 0x43D250, 0x43D430..0x43D4FD). The falloff and the pan
// are the sound effects' own (audio/placing.ts); the level goes through the
// speech mixer and not the effects' (audio/mixer.ts, `speechLevel`); the
// speed is the recording's own (0x43D180 with 100, 0x43B455).
//
// The arithmetic is pure; the nodes are the line's own stereo path, played by
// audio/pigVoice.ts.

import { speechLevel } from './mixer'
import { bearingPan, fallen, falloff, panGains } from './placing'
import type { Aside } from './placing'

/** A line as placed: its volume after the falloff, on the exe's 0..100, and
 * its pan, −100..100. */
export interface LinePlaced {
  heard: number
  pan: number
}

/**
 * **A pig's line placed**: `volume` (100, or 50 for the turn's opening said
 * from shelter) cut by the distance, and panned by the bearing — the effects'
 * formulas, the same constants (0x43C103..0x43C14E, 0x43D43C..0x43D480;
 * `anim/audio-events.md` steps 7 and 8).
 *
 * `starting` is which of the two does it. As the line starts, 0x43BD70 asks
 * for the bearing when the volume it was GIVEN is positive (`test bp, bp` at
 * 0x43C164); every step after, 0x43D250 asks when the FADED one is (0x43D493),
 * and leaves one the distance has silenced in the middle (0x43D4F0).
 */
export function linePlaced(volume: number, { distance, bearing }: Aside, starting: boolean): LinePlaced {
  const heard = fallen(volume, falloff(distance))
  return { heard, pan: (starting ? volume : heard) > 0 ? bearingPan(bearing) : 0 }
}

/** The line's own way to the speakers. */
export interface LineOut {
  /** Where the line's source goes. */
  input: AudioNode
  /** Its level and its pan now: the volume through the speech mixer, the pan
   * through the pan setter (0x43D0A0, 0x43D0E0). */
  set(placed: LinePlaced): void
}

/**
 * A gain at the line's level and the two speakers' gains under it, joined into
 * `out`, the speech bus (audio/mixer.ts, `speechOut`). The pan setter 0x43D0E0
 * holds the pan to −100..100, takes ×40 and snaps past ±3500 to one side
 * silent (0x43D0F3..0x43D15B, `speech/sarge-builder.md` § Pan), which is the
 * effects' setter's arithmetic (`panGains`).
 */
export function createLineOut(ctx: AudioContext, out: AudioNode): LineOut {
  const level = ctx.createGain()
  const left = ctx.createGain()
  const right = ctx.createGain()
  const sides = ctx.createChannelMerger(2)
  level.connect(left)
  left.connect(sides, 0, 0)
  level.connect(right)
  right.connect(sides, 0, 1)
  sides.connect(out)
  return {
    input: level,
    set({ heard, pan }) {
      level.gain.value = speechLevel(heard)
      const gains = panGains(pan)
      left.gain.value = gains.left
      right.gain.value = gains.right
    }
  }
}
