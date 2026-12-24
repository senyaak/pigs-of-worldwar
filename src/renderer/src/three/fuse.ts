// Drawing a planted charge's burning fuse, effect 0x1D: the entries of the engine's list
// that have one (lib/game/fuse.ts, the snapshot's `effects`).
//
// Ten of the cloud's records, at the cloud's own size and colour laws, each drawn as every
// cloud's record is (three/cloudPool.ts): added to what is behind it, as play has it too,
// "в оригинале там не дым а искры когда он горит".
//
// The exe's records and sizes are world units, and the exe draws its models at half
// size as the remake does (docs/facts/space-and-scale.md, 0x45de90, 0x45e443), so its
// pig is this one: five box units, 320 (`PIG_HEIGHT`, `lib/game/obstacles.ts`). So
// neither is scaled here by `MODEL_SCALE` (docs/facts/effects.md), as a ring's and
// a fireball's are not (`three/ringMesh.ts`, `three/cloudSprite.ts`).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { fuseOut } from '../../../lib/game/fuse'
import type { Point } from '../../../lib/game/pose'
import { createCloudPool } from './cloudPool'
import type { SquareParts } from './squarePool'

export interface FuseArt {
  /** Lay out the fuses of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame. */
  draw(effects: readonly Effect[]): void
  /** Where each fuse still BURNING stands, game space: 0x3C over its charge
   * (lib/game/fuse.ts, `fuseSeat`). One whose charge is gone burns no more, though its
   * last records are drawn a frame longer. */
  burning(): readonly Point[]
  dispose(): void
}

export function createFuseArt(parts: SquareParts): FuseArt {
  const pool = createCloudPool(parts)
  let burning: Point[] = []
  return {
    draw(effects) {
      burning = effects.flatMap(({ hung }) =>
        hung !== null && 'fuse' in hung.art && hung.seat !== null ? [hung.seat.at] : []
      )
      pool.draw(effects, ({ hung }) => {
        if (hung === null || !('fuse' in hung.art) || fuseOut(hung.art.fuse)) return []
        const { fuse } = hung.art
        return [{ records: fuse, colourOf: (nth) => fuse.colours[nth] }]
      })
    },
    burning: () => burning,
    dispose() {
      pool.dispose()
      burning = []
    }
  }
}
