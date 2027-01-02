// THE DAMAGE NUMBERS, DRAWN: the digits of each in the exe's own art, over the world
// (lib/game/numberDigits.ts), and the hearts a heal's lets rise, which are squares of the
// world like any effect's (lib/game/damage.ts; the snapshot's `effects`).
//
// Game space (Y-down), under the battle's converted root.

import { NUMBER_MOTE } from '../../../lib/game/damage'
import type { DamageNumber } from '../../../lib/game/damage'
import type { Effect } from '../../../lib/game/effects'
import { moteSize } from '../../../lib/game/motes'
import type { Mote } from '../../../lib/game/motes'
import { digitLaw, numberChannel } from '../../../lib/game/numberDigits'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { moteSprite } from './moteSprite'
import { createSquarePool, filedAt } from './squarePool'
import type { Square, SquareParts } from './squarePool'

/** What they wear, out of `EXPLTIMS.MAD`: the ten digits, 0 first, and the heart
 * (lib/game/explTims.ts). One that could not be read is null and is not drawn. */
export interface NumberImages {
  digits: readonly (TimImage | null)[]
  heart: TimImage | null
}

/** One number as the last layout left it: where its particle is, game space, what it says
 * and its particle's age. */
export interface DrawnNumber extends Pick<DamageNumber, 'value' | 'style'> {
  at: Point
  age: Mote['age']
}

/** One heart as the last layout left it: where it stands, game space, its age, its drawn
 * width and the colour it was drawn in, 0..1. */
export interface DrawnHeart {
  at: Point
  age: Mote['age']
  width: number
  colour: readonly [number, number, number]
}

export interface NumberArt {
  /** Lay out the numbers of exactly these effects, and their hearts, and hide the rest;
   * with none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/damage-number.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every number the last layout put up… */
  drawn(): readonly DrawnNumber[]
  /** …and every heart. */
  hearts(): readonly DrawnHeart[]
  dispose(): void
}

/** A digit to lay, and which it is. */
interface LaidDigit {
  digit: number
  square: Square
}

export function createNumberArt(parts: SquareParts, { digits, heart }: NumberImages): NumberArt {
  const pools = digits.map((art) => (art === null ? null : createSquarePool(parts, art)))
  const heartPool = heart === null ? null : createSquarePool(parts, heart)
  let numbers: DrawnNumber[] = []
  let hearts: DrawnHeart[] = []

  /** The digits of one number, `first` the place of its first in its effect's filing. */
  const digitsOf = (mote: Mote, value: number, effect: number, first: number): LaidDigit[] => {
    const { x, y, z, age, kind } = mote
    const text = [...String(value)]
    const [r, g, b] = kind.colour.map((c) => numberChannel(c, age) / 255)
    return text.map((digit, nth) => ({
      digit: Number(digit),
      square: {
        x,
        y,
        z,
        width: 1,
        colour: [r, g, b],
        place: filedAt(effect, first + nth),
        law: digitLaw(moteSize(mote), nth, text.length)
      }
    }))
  }

  return {
    draw(effects) {
      const height = parts.squares.height()
      const laid: LaidDigit[] = []
      const risen: Square[] = []
      numbers = []
      hearts = []
      effects.forEach(({ number }, effect) => {
        if (number === null) return
        const { value, style, slots } = number
        // The array's order is the filing's (0x489CA8), a number as many as it has digits.
        let filed = 0
        for (const mote of liveMotes(slots)) {
          const { x, y, z, age } = mote
          if (mote.kind.type === NUMBER_MOTE.type) {
            const own = digitsOf(mote, value, effect, filed)
            filed += own.length
            laid.push(...own)
            numbers.push({ at: { x, y, z }, value, style, age })
            continue
          }
          const sprite = moteSprite(mote, height)
          risen.push({ ...sprite, place: filedAt(effect, filed) })
          hearts.push({ at: { x, y, z }, age, width: sprite.width, colour: sprite.colour })
          filed += 1
        }
      })
      pools.forEach((pool, n) => pool?.draw(laid.filter(({ digit }) => digit === n).map(({ square }) => square)))
      heartPool?.draw(risen)
    },
    drawn: () => numbers,
    hearts: () => hearts,
    dispose() {
      for (const pool of [...pools, heartPool]) pool?.dispose()
      numbers = []
      hearts = []
    }
  }
}
