// THE EXECUTOR'S RE-PLAN: whether the computer's target still stands where it
// was seen (`ai/kind-10000-inside.md` § The re-plan 0x444237).
//
// The exe keeps the target's place in three words, `[ai+0x474..0x478]`, and on
// every call of the executor 0x4440F0, one an exe frame, compares them with the
// target's body before any arm runs. A difference is a re-think on the plan's
// own kind. The brain keeps the words and does the re-think (lib/game/grunt.ts);
// the seat, which holds an order over many frames, asks the same question of the
// live pig to know when to cut it (lib/game/battle/machine.ts).
//
// Pure.

import type { ExePoint } from './aimFlight'
import type { FieldPig } from './ai'
import { FRAME_SECONDS } from './ballistics'
import { wholeHundredths } from './battleClock'

/** The target `[ai+0x3C4]` and the words its place was last stored in. */
export interface WatchedTarget {
  id: FieldPig['id']
  at: ExePoint
}

/** The words where there is no target: -1 in each (0x449454..0x449467,
 * 0x449524..0x449532). */
export const NO_WORDS: ExePoint = { x: -1, y: -1, z: -1 }

/** Whether the body is off the words on any of the three axes, both whole
 * (0x444154..0x4441B0). */
export const offWords = (words: ExePoint, body: ExePoint): boolean =>
  words.x !== body.x || words.y !== body.y || words.z !== body.z

/** One exe frame of the battle clock, hundredths (`scale/frame-rate.md`). */
const FRAME_HUNDREDTHS = Math.round(FRAME_SECONDS * 100)

/** Which exe frame of the battle the clock is in: the executor is called once
 * in each (0x4416D6). */
export const executorCall = (clock: number): number => Math.floor(wholeHundredths(clock) / FRAME_HUNDREDTHS)
