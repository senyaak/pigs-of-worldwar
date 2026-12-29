// THE CRATES THAT WAIT FOR A HANDOVER: the map's own that carry a number, and the
// one the skip-turn ladder makes.
//
// `[exe]` `objects/pickup-turn.md` (the disasm repo). The pickup's constructor
// keeps the count it is handed, field 12 of the map's record; with one that is not
// 0 it holds the pickup back: 0xA00 up, out of the physics and not drawn
// (0x46450D..0x464559). `Game::NextTurn` walks the pickups after it has counted the
// handover, and switches on every one whose count the handovers have reached,
// equal or past, in the order they were made (0x497353..0x497394). 255 is a count
// like any other. The ladder hands its crate the count as it stands (0x496FC8), so
// the walk of the very same call lets it go, after the map's.
//
// Pure: who waits, for which count, and from how high each comes. The descent is
// lib/game/airDrop.ts's, the walk lib/game/battle/arrival.ts's.

import type { Game } from './game'
import { pickupModelOf } from './pickupModel'
import type { MapObject } from '../formats/pog'
import type { Point } from './pose'

/** The record's field that holds the count (0x4A5BA0). */
const COUNT_FIELD = 12

/** One pickup that waits. */
export interface CountedPickup {
  id: MapObject['id']
  /** The handover it comes down on. */
  count: Game['handovers']
  /** The height it was made at, the lift not yet on it. */
  y: Point['y']
}

export interface CrateHandovers {
  /** This one waits, hidden and out of the world. */
  hold(pickup: CountedPickup): void
  /** …and where it was made, or null for one that does not wait. */
  held(id: MapObject['id']): CountedPickup | null
  /** The handovers have come to this many: those let go, off the list, in the order made. */
  due(handovers: Game['handovers']): CountedPickup[]
}

/** The map's records that wait, by id and count, in the file's order. The training
 * ground's never do (0x4A5BA9). */
export const countedRecords = (
  objects: readonly MapObject[],
  training: boolean
): Pick<CountedPickup, 'id' | 'count'>[] =>
  training
    ? []
    : objects
        .filter((one) => pickupModelOf(one.name) !== null && one.fields[COUNT_FIELD] !== 0)
        .map((one) => ({ id: one.id, count: one.fields[COUNT_FIELD] }))

export function createCrateHandovers(): CrateHandovers {
  let waiting: CountedPickup[] = []
  return {
    hold: (pickup) => {
      waiting.push(pickup)
    },
    held: (id) => waiting.find((one) => one.id === id) ?? null,
    due(handovers) {
      const out = waiting.filter((one) => handovers >= one.count)
      waiting = waiting.filter((one) => handovers < one.count)
      return out
    }
  }
}
