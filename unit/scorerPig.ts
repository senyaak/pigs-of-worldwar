// A pig on the field for the scorer's specs (unit/blowPrice.spec.ts,
// unit/healPrice.spec.ts, unit/cratePrice.spec.ts): a GRUNT on foot at full
// health unless told. Heights are given in the exe's own units.

import type { FieldPig } from '../src/lib/game/ai'
import { ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { maxHealthFor } from '../src/lib/game/health'
import { fromExeY } from '../src/lib/game/terrain'

export const fieldPig = (over: Partial<FieldPig> & { id: number; side: number }, exeY = 0): FieldPig => {
  const rank = over.rank ?? 0
  const max = maxHealthFor(recordFor(rank, ONE_PLAYER))
  return {
    x: 0,
    z: 0,
    nation: over.side,
    rank,
    health: max,
    maxHealth: max,
    inside: null,
    hidden: false,
    poisoned: false,
    frozen: false,
    mad: false,
    feetDown: true,
    swimming: false,
    kills: 0,
    dealt: 0,
    ...over,
    // The remake counts heights down (lib/game/terrain.ts, `fromExeY`).
    y: -fromExeY(exeY)
  }
}
