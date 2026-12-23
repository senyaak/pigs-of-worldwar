// THE TURN CLOCK'S TICK, seen from the battle: on which steps it sounds, and
// when one that was stopped starts over (lib/game/clockTick.ts has its levels,
// audio/clockTick.ts plays it). `anim/clock-tick.md` § What stops it.
//
// The exe keeps one handle, `[game+0x52A]`: every step of the mode machine
// either stops the tick, or sets its volume and pitch, or starts a new one
// from the top of the file when none plays. Here a tick has a NUMBER instead
// of a handle, and a tick stopped and started again is the next number.

import { FRAME_SECONDS } from '../ballistics'
import { ClockHold } from '../clockHold'
import { tickAt } from '../clockTick'
import type { TickLevel } from '../clockTick'
import type { BattleCore } from './core'

/** The tick as whoever plays it reads it: which one, and how loud and high. */
export interface ClockTickView extends TickLevel {
  /** One more for each tick started: a new number is a new tick, from the top
   * of its file. */
  tick: number
}

/** What the battle keeps of it. */
export interface TurnTick {
  /** The tick sounding, or null. */
  now: ClockTickView | null
  /** How many have been started. */
  started: number
  /** Seconds a tick just cut stays silent before the next starts. */
  silentFor: number
}

export const noTurnTick = (): TurnTick => ({ now: null, started: 0, silentFor: 0 })

/** Stop the tick: `Game::NextTurn`, whatever the mode (0x48F53F..0x48F564),
 * and every step the tick may not sound on (0x490932..0x49095F). */
export const stopTick = (tick: TurnTick): void => {
  tick.now = null
  tick.silentFor = 0
}

/**
 * The fire routine stops the tick for a skill whose record watches the hurt
 * (+0x1D, 0x4942A2..0x4942C9). For a skill FIRE presses, the clock's hold stops
 * it anyway; what this is for is 53 MEDIC and 55 HIDE, which the skill menu
 * fires and nothing holds the clock for (lib/game/battle/menuFire.ts), so the
 * tick comes back from its first one a step later (0x4908E8..0x490929).
 * The computer fires 55 ahead of the step's own tick (0x4906A7), and its tick
 * starts over at once.
 */
export const cutTick = ({ state, computerTurn }: BattleCore): void => {
  state.clockTick.now = null
  state.clockTick.silentFor = computerTurn() ? 0 : FRAME_SECONDS
}

/**
 * Whether the tick may sound on this step. Not in the modes that stop it by
 * their number, 0..4 (0x4907EC) — the opening drop, the end of the game, a side
 * missing its turn, the start of a turn — and not while the clock is held
 * (0x490807). Nor in a turn a computer's blow from a vehicle holds, whose
 * elapsed time is the length whenever it is asked (0x490825,
 * lib/game/battle/vehicleBlow.ts). Every other mode lets it run, the end of a
 * turn included. The pause, mode 8, steps no battle: its stop is the sound's
 * (audio/clockTick.ts).
 */
const maySound = ({ game, dropIn, state }: BattleCore): boolean =>
  !dropIn.running() &&
  state.ending === null &&
  state.missed === null &&
  !game.starting &&
  state.clockHold === ClockHold.Down &&
  !state.blowPressed

/** One step of the tick, after the clock's own (0x4907E6..0x490960). */
export const tickBeat = (core: BattleCore, delta: number): void => {
  const tick = core.state.clockTick
  const level = maySound(core) ? tickAt(core.game.timeLeft) : null
  if (level === null) {
    stopTick(tick)
    return
  }
  if (tick.now === null) {
    tick.silentFor = Math.max(0, tick.silentFor - delta)
    if (tick.silentFor > 0) return
    tick.started++
  }
  tick.now = { tick: tick.started, ...level }
}
