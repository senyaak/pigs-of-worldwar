// THE TURN CLOCK'S TICK: how loud and how high it is for the time left.
//
// Read whole in `anim/clock-tick.md` (the disasm repo), the block
// 0x4907E6..0x490960 the mode machine runs once a step: one looping sound,
// S_CLOCK, over a turn's last fifteen seconds. Its volume comes up from
// nothing over the first five and its pitch goes up over the last five. Which
// steps it may sound on is the battle's (lib/game/battle/clockTick.ts), and
// playing it the sound domain's (audio/clockTick.ts).
//
// Pure: numbers in, numbers out, in the exe's whole hundredths.

/** One step of the tick, on the exe's scales: 100 is nominal for both. */
export interface TickLevel {
  /** 0..100, before the speech duck and the mixer. */
  volume: number
  /** Percent of as recorded: the loop runs faster as it goes higher. */
  pitch: number
}

/** The tick runs with this much of the turn left or less, hundredths
 * (0x4908F2..0x490905). */
export const TICK_FROM = 1500
/** …and its pitch rises from here to the end (0x49087E). */
export const TICK_RISES_FROM = 500

/**
 * The tick with `seconds` left on the turn, or null when there is none: above
 * fifteen seconds, and with no time left (0x490827).
 *
 * The volume is a fifth of what has gone past fifteen seconds, at most 100
 * (0x49082D..0x490875); the pitch is 100 and a tenth of what has gone past five
 * (0x49087E..0x4908A9). Both divisions round down.
 */
export const tickAt = (seconds: number): TickLevel | null => {
  const left = Math.round(seconds * 100)
  if (left <= 0 || left > TICK_FROM) return null
  return {
    volume: Math.min(100, Math.floor((TICK_FROM - left) / 5)),
    pitch: 100 + Math.floor(Math.max(0, TICK_RISES_FROM - left) / 10)
  }
}
