// The front end's frame count, the seed a fresh level code is made from.
//
// `[exe]` `frontend/level-code.md` § A fresh code: the frontend loop adds one
// to `[0x51178C]` on every pass of its frame (0x42749A..0x4274A1), and nothing
// else adds to it; a battle is outside that loop. The remake's front end steps
// its screens on the battle's 40 ms (FRAME_SECONDS), so the count is the time a
// front-end record has been up, in those frames, the remainder carried
// (lib/game/generated/frontendRandom.ts holds the seed and the stream).

import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { FrontendRandom } from '../../../lib/game/generated/frontendRandom'

const TICK_MS = FRAME_SECONDS * 1000

export interface FrontendFrames {
  /** Whether a front-end record is up from now on. */
  run(on: boolean): void
  /** A fresh code, 0x41A650, from the frames counted so far. */
  freshCode(): string
  /** The seed and the stream, the frames counted so far added. */
  random(): FrontendRandom
}

export function createFrontendFrames(now: () => number = () => performance.now()): FrontendFrames {
  const random = new FrontendRandom()
  /** When the count last moved, or null while no record is up. */
  let since: number | null = null
  let carried = 0
  const account = (): void => {
    if (since === null) return
    const at = now()
    const ms = at - since + carried
    const frames = Math.floor(ms / TICK_MS)
    carried = ms - frames * TICK_MS
    random.tick(frames)
    since = at
  }
  return {
    run(on) {
      account()
      since = on ? now() : null
    },
    freshCode() {
      account()
      return random.freshCode()
    },
    random() {
      account()
      return random
    }
  }
}
