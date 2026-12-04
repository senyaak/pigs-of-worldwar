// EVERY PIG'S LEGS, on the exertion counter (lib/game/exertion.ts).
//
// The exe does it in the pig's own update, which runs for every pig in every
// mode, off the movement byte the LAST frame's `Pig::Walk` raised (0x46d550 for
// the acting pig, 0x46d728 for the rest; `terrain/boundary.md`). So here it runs
// before any beat can end the frame, and reads the step the legs took last frame.

import { Effort, tireAll } from '../exertion'
import type { Pig } from '../game'
import type { LocomotionState } from '../locomotion'
import type { BattleCore } from './core'

/** Spend the step, the way the update spends the byte: once read it is down. */
const spend = (legs: LocomotionState | null): Effort => {
  if (legs === null) return Effort.Still
  const effort = legs.effort
  legs.effort = Effort.Still
  return effort
}

/** One frame of every living pig's legs. The acting pig walks on `state.loco`,
 * a pig on its way home or mad on its own (lib/game/walkHome.ts,
 * lib/game/madRun.ts), and nobody else is walked at all. */
export const tireEveryone = (core: BattleCore, delta: number): void => {
  const { game, walkHome, madRun, everyone, state } = core
  const legsOf = (pig: Pig): LocomotionState | null => {
    const home = walkHome.legs(pig)
    if (home !== null) return home
    // A MAD pig runs on legs of its own too — the acting one on `state.loco`,
    // which is the line below (lib/game/madRun.ts).
    const mad = madRun.legs(pig)
    if (mad !== null && pig !== game.currentPig) return mad
    return pig === game.currentPig ? state.loco : null
  }
  tireAll(everyone(), (pig) => spend(legsOf(pig)), delta)
}
