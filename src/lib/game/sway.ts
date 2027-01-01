// THE SWAY DOWN THE RIFLE CAM: a random step on the aim and another on the
// heading, once an exe pass, 25 a second (`weapons/fire/sights-sway.md`,
// 0x495470).
//
// The steps add up and nothing takes them back, so the sights tremble and wander
// off until the player brings them home. It is the aim itself that moves: the view,
// the barrel, the dial and the shot all read it. Every draw is fresh, so there is
// no period; the sine and the cosine only shape it.
//
// The divisor says how large: it falls as the sights stay up, for 500 passes, and
// the SNIPER RIFLE's rises with its zoom (0x4954E5..0x49551A, 0x4955D6..0x4955F9).
//
// Pure: numbers in, numbers out.

import { AIM_UNITS } from './aim'
import type { Pig } from './game'
import type { Rand } from './random'
import { HAIR } from './scopeKeys'
import { SKILL } from './skills'
import type { ZoomState } from './zoom'

/** The passes it grows for (0x495492..0x49549F). */
export const SWAY_GROWS = 500
/** What the draw's sine is out of (0x4BD510). */
const WHOLE = 4096
/** The divisor before anything is taken off it: 11's, which its zoom adds to
 * (0x495514), and any other gun's (0x4955ED). */
const SNIPER_DIVISOR = 2048
const GUN_DIVISOR = 1536

/** What one or more passes ask for, 4096ths of a turn: the aim's change, positive
 * up, and the turn's, positive right. */
export interface SwayStep {
  aim: number
  turn: number
}

/** What is being aimed, and how far it has zoomed. */
export interface Swayed {
  holding: Pig['holding']
  zoom: ZoomState['value']
}

/** How steady the sights are on their `count`th pass: the most a step can be is
 * 4096 over this. */
export const swayDivisor = ({ holding, zoom }: Swayed, count: number): number => {
  const tired = Math.trunc((256 * count) / 125)
  return holding === SKILL.SNIPER_RIFLE ? SNIPER_DIVISOR + Math.trunc(zoom / 4) - tired : GUN_DIVISOR - tired
}

/** A whole number over another, toward zero, and never −0. */
const over = (whole: number, divisor: number): number => Math.trunc(whole / divisor) + 0

export interface Sway {
  /** `passes` more with the rifle cam up. The first comes as the view does. */
  step(what: Swayed, passes: number, rand: Rand): SwayStep
  /** The rifle cam is down: the next time it is up starts from the smallest steps
   * (0x492ECF). */
  rest(): void
}

export function createSway(): Sway {
  /** Passes since the view came up, `[game+0x530]`. */
  let count = 0
  /** What is left of the pass the last step was made on, 0..1. */
  let left = 0
  /** A random angle: one of 4096 equal parts of the turn (0x4954BB). */
  const angle = (rand: Rand): number => ((rand() & (AIM_UNITS - 1)) * 2 * Math.PI) / AIM_UNITS
  return {
    step(what, passes, rand) {
      const asked: SwayStep = { aim: 0, turn: 0 }
      for (let rest = passes; rest > HAIR; ) {
        if (left <= HAIR) {
          count = Math.min(SWAY_GROWS, count + 1)
          const divisor = swayDivisor(what, count)
          // The aim's draw first, then the heading's (0x4954B6, 0x495536).
          asked.aim += over(Math.trunc(WHOLE * Math.sin(angle(rand))), divisor)
          asked.turn += over(Math.trunc(WHOLE * Math.cos(angle(rand))), divisor)
          left = 1
        }
        const taken = Math.min(rest, left)
        left -= taken
        rest -= taken
      }
      return asked
    },
    rest() {
      count = 0
      left = 0
    }
  }
}
