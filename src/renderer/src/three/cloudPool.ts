// THE RECORDS of the effects' clouds, DRAWN: a blast's, a hoof puff's and a fuse's
// (lib/game/cloud.ts), each a square of one colour with no image (three/squarePool.ts),
// where and as wide as three/cloudSprite.ts lays it.
//
// Game space (Y-down), under the battle's converted root.

import type { Blob, CloudRecords } from '../../../lib/game/cloud'
import type { Effect } from '../../../lib/game/effects'
import type { Point } from '../../../lib/game/pose'
import { cloudSprite } from './cloudSprite'
import type { CloudColour } from './cloudSprite'
import { createSquarePool, filedAt } from './squarePool'
import type { SquareParts } from './squarePool'

/** One of a cloud's records as the last layout left it: where its sprite stands, game space,
 * its authored colour, its cloud's age and its drawn width. */
export interface DrawnBlob {
  at: Point
  colour: CloudColour
  age: CloudRecords['age']
  width: number
}

/** A cloud to draw: its records, and the colour of each. */
export interface ColouredCloud {
  records: CloudRecords
  colourOf(nth: number): CloudColour
}

export interface CloudPool {
  /** Lay out exactly the clouds `cloudsOf` finds on these effects, the whole of the
   * engine's list in its order, and hide the rest. */
  draw(effects: readonly Effect[], cloudsOf: (effect: Effect) => readonly ColouredCloud[]): void
  /** Show what the last layout put up, or hide it. */
  show(live: boolean): void
  /** Every record the last layout put up. */
  drawn(): readonly DrawnBlob[]
  dispose(): void
}

export function createCloudPool(parts: SquareParts): CloudPool {
  const pool = createSquarePool(parts, null)
  let drawn: DrawnBlob[] = []

  return {
    draw(effects, cloudsOf) {
      const height = parts.squares.height()
      const laid = effects.flatMap((effect, e) =>
        cloudsOf(effect)
          .flatMap(({ records, colourOf }) => records.blobs.map((blob: Blob, i) => ({ records, blob, colour: colourOf(i) })))
          .map(({ records, blob, colour }, n) => ({
            authored: colour,
            age: records.age,
            place: filedAt(e, n),
            ...cloudSprite(records, blob, colour, height)
          }))
      )
      pool.draw(laid)
      drawn = laid.map(({ authored, age, x, y, z, width }) => ({ at: { x, y, z }, colour: authored, age, width }))
    },
    show: (live) => pool.show(() => live),
    drawn: () => drawn,
    dispose() {
      pool.dispose()
      drawn = []
    }
  }
}
