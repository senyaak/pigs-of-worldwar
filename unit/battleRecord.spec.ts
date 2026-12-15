// WHAT THE BATTLE HANDS BACK of the promotion points (ui/battle/record.ts):
// the player's five pigs' alone.
//
// The exe counts a PROPOINT on the pig that walked into it, `[pig+0x1DE]`
// (0x4659D2), whichever side it is of; the battle writes each pig's count into
// its own roster slot (`+0x22`, 0x497930), and the debrief adds up team 0's
// five slots (0x484879..0x484897; `debrief/notes.md`). So a computer pig's
// count stays on a roster the debrief never reads.

import { test, expect } from '@playwright/test'

import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { listenRecord } from '../src/renderer/src/ui/battle/record'

/** Two sides: the player's pigs 1 and 2 in slots 0 and 1, a computer's 3. */
const bench = (): { bus: BattleBus; points: () => number[] } => {
  const state = {
    game: {
      players: [
        {
          pigs: [
            { id: 1, index: 0 },
            { id: 2, index: 1 }
          ]
        },
        { pigs: [{ id: 3, index: 0 }] }
      ]
    },
    fallen: [] as number[],
    points: [] as number[]
  }
  const bus = createBus()
  listenRecord({ state } as unknown as UiCore, bus, () => undefined)
  return { bus, points: () => state.points }
}

test("R1: a computer pig's PROPOINT is not among the player's", { tag: '@nodata' }, () => {
  const { bus, points } = bench()
  bus.emit({ kind: 'promotionPoint', pig: 3, id: 22, total: 1 })
  // exe: [pig+0x1DE] of a pig of another team is in no slot the sum reads —
  // 0x484879..0x484897 walks team 0's five (0x51F198) and nobody else's.
  expect(points()).toEqual([])
  // The player's own pickup beside it still counts, under its own record.
  bus.emit({ kind: 'promotionPoint', pig: 2, id: 23, total: 1 })
  expect(points()).toEqual([23])
})

test("the player's own pigs' PROPOINTs all count, a pig's that then dies too", { tag: '@nodata' }, () => {
  const { bus, points } = bench()
  bus.emit({ kind: 'promotionPoint', pig: 1, id: 22, total: 1 })
  bus.emit({ kind: 'promotionPoint', pig: 2, id: 23, total: 1 })
  // exe: the writeback empties a dead pig's slot and still writes its count
  // (0x49797F..0x497A25, debrief/edit-squad.md), and the sum asks no slot
  // whether it is empty (0x484879..0x484897).
  bus.emit({ kind: 'killed', pig: 1 })
  expect(points()).toEqual([22, 23])
})
