// Drawing the trails behind projectiles and a jetpack's pack let go: effects 0x14,
// 0x15, 0x16, 0x17 and the flame throwers' 0x1B, the entries of the engine's list that
// have one (lib/game/hungEffect.ts, `trailMotes`; the snapshot's `effects`).
//
// The smoke, 0x14..0x17, is drawn as every particle is (three/puffPool.ts), in the soft
// blob (three/softBlob.ts).
//
// The fire, 0x1B: both its particle types, 0x1A and 0x1B, name texture 0 (0x486FFD,
// 0x486FC9), so each wears `ptp0` (`weapons/fire/flame-trail.md` § The two particle types).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { hungId, trailMotes } from '../../../lib/game/hungEffect'
import type { HungEffect } from '../../../lib/game/hungEffect'
import { TrailId } from '../../../lib/game/trail'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'
import { softBlob } from './softBlob'
import type { SquareParts } from './squarePool'

/** One puff as the last layout left it: the effect it is of, where its sprite stands,
 * game space, its age, its drawn width and the colour it was drawn in, 0..1. */
export interface DrawnTrailPuff {
  effect: number
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
}

export interface TrailArt {
  /** Lay out the trails of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/trail-paint.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every puff the last layout put up. */
  drawn(): readonly DrawnTrailPuff[]
  dispose(): void
}

const isFire = ({ art }: HungEffect): boolean => 'flameTrail' in art

/** The trails, the flame throwers' in `ptp0`. */
export function createTrailArt(parts: SquareParts, ptp0: TimImage | null): TrailArt {
  const fire = createPuffPool(parts, ptp0)
  const smoke = createPuffPool(parts, softBlob())
  let drawn: DrawnTrailPuff[] = []

  const puffOf = (id: number, { at, age, width, colour }: DrawnPuff): DrawnTrailPuff => ({ effect: id, at, age, width, colour })

  return {
    draw(effects) {
      smoke.draw(effects, ({ hung }) => (hung === null || isFire(hung) ? [] : trailMotes(hung.art)))
      fire.draw(effects, ({ hung }) => (hung !== null && isFire(hung) ? trailMotes(hung.art) : []))
      drawn = [
        ...smoke.drawn().flatMap((one) => {
          const { hung } = effects[one.effect]
          return hung === null ? [] : [puffOf(hungId(hung.art), one)]
        }),
        ...fire.drawn().map((one) => puffOf(TrailId.Flame, one))
      ]
    },
    drawn: () => drawn,
    dispose() {
      smoke.dispose()
      fire.dispose()
      drawn = []
    }
  }
}
