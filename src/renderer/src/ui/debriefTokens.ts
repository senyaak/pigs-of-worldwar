// WHERE THE DEBRIEF'S TOKENS STAND AND HOW FAST THEY TURN — the page's own
// numbers (`[exe]` debrief/token.md § The draw and § The spin, 0x4845E0).
//
// Pure, with no three.js in it, so a unit spec can hold it to the reading;
// `ui/debrief.ts` decides WHICH tokens show and `three/tokenScene.ts` draws them.

import { TURN_STEPS } from '../three/tokenTurn'
import type { TokenPlace } from '../three/tokenScene'

/** Under LEVEL COMPLETE — the point for finishing (0x484C06). */
const FINISHING = { x: 1950, y: 700, z: 7000 }
/** Under SURVIVAL BONUS (0x484C52). */
const SURVIVAL = { x: 1950, y: -500, z: 7000 }
/** The SPECIAL BONUS row, its tokens `step` apart (0x484D05, 0x484D0E). */
const SPECIAL = { x: 1950, y: -1700, z: 7000, step: 750 }

/** Which of the page's tokens show. */
export interface TokensShown {
  finishing: boolean
  survival: boolean
  /** How many the SPECIAL BONUS row holds. */
  row: number
  /** How many of the row were earned: the rest are dimmed (`collected <= i`,
   * 0x484D05's last argument). */
  earned: number
}

/** The places of the tokens `shown`, in the order the page draws them. */
export function tokenPlaces(shown: TokensShown): TokenPlace[] {
  const places: TokenPlace[] = []
  if (shown.finishing) places.push({ ...FINISHING, dim: false })
  if (shown.survival) places.push({ ...SURVIVAL, dim: false })
  // The row centres on the column: x = 1950 + (750 − 750·n)/2 + 750·i.
  const first = SPECIAL.x + (SPECIAL.step - SPECIAL.step * shown.row) / 2
  for (let i = 0; i < shown.row; i++) {
    places.push({ x: first + SPECIAL.step * i, y: SPECIAL.y, z: SPECIAL.z, dim: shown.earned <= i })
  }
  return places
}

/** The angle steps once for every whole SPIN_MS of the clock (0x484D54). */
export const SPIN_MS = 5
/** …by SPIN_STEP of TURN_STEPS (0x484D6E). */
export const SPIN_STEP = 0x19

/** The page's one angle — every token turns by it, in step — and the clock's
 * milliseconds not yet turned. */
export interface TokenSpin {
  angle: number
  carried: number
}

/** The page opens with the angle and the carry at zero (0x4845EE, 0x4845F2). */
export const startSpin = (): TokenSpin => ({ angle: 0, carried: 0 })

/**
 * Once a frame, the milliseconds the clock moved since the last (0x484D40..
 * 0x484D80): past SPIN_MS carried, the angle takes (carried − 1) / SPIN_MS
 * whole steps and the carry gives up SPIN_MS for each. The clock is the wall
 * clock, so the turn does not depend on the frame rate. Returns the steps taken.
 */
export function advanceSpin(spin: TokenSpin, ms: number): number {
  spin.carried += ms
  if (spin.carried <= SPIN_MS) return 0
  const steps = Math.floor((spin.carried - 1) / SPIN_MS)
  spin.angle = (spin.angle + SPIN_STEP * steps) & (TURN_STEPS - 1)
  spin.carried -= SPIN_MS * steps
  return steps
}
