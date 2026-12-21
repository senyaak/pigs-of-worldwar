// Who a generated level fields, and where: every side that was set up, its
// pigs dropped on free tiles of the made ground.
//
// `[exe]` `parachute/drop-heights.md` (the row 0x4A696D) and
// `objects/gen-objects.md` § The pigs: on map id 0x35 and up the loader takes
// 0x4A6322 → 0x4A680A → 0x4A68D0, which adds to every team as many pigs as
// 0x450AB0 says (`pigsPerSide`), side after side, and then hands the whole list
// to 0x453980 (0x4A69A8), the drop (`pigDrop.ts`). Its x, y and z are the body's
// at the tile's centre, the ground plus the box's half-height, "left in the
// parachute state at ground height" (0x453ECE..0x453ED7): no lift, so here each
// pig stands where it was dropped — what the parachute state does with it there
// is the note's open question (§ What is still open). Its facing is a turn of
// `rand % 0xFFF` from the yaw the pig was made with (0x453EDA..0x453EF0); that
// yaw is unread (`objects/gen-objects.md` § Open), and on one machine the turn
// comes off the clock, so the facing is the turn alone.
//
// Pure: the made ground's cells, its large objects, the sides and a stream in,
// the squads out.

import type { MapObject } from '../../formats/pog'
import type { Game } from '../game'
import type { MapCells } from '../mapCells'
import { NO_FALLBACK } from '../fallbackSpot'
import { pigsPerSide } from '../multiPlayerFielding'
import { setUpSquad } from '../muster'
import type { MultiPlayerSides, Squad } from '../muster'
import type { CrtRand } from './crtRand'
import { dropPigs } from './pigDrop'
import type { PigDrop } from './pigDrop'

/** A turn of the exe's angle: 0x1000 to the circle. */
const TURN = 0x1000

export interface GeneratedFielding {
  squads: Squad[]
  /** The drop, its busy grid as the crates get it (0x453F93..0x453F9B). */
  drop: PigDrop
}

/** The sides on the generated level, as many pigs each as FIELD CONDITIONS'
 * PIGS row gives: `mirrored` is the level's `[0x52075C]`. */
export function fieldGenerated(
  cells: MapCells,
  objects: readonly MapObject[],
  setUp: MultiPlayerSides,
  mirrored: boolean,
  rand: CrtRand
): GeneratedFielding {
  const each = pigsPerSide(setUp.sides.length as Game['playerCount'], setUp.pigs)
  const sides = setUp.sides.flatMap((_, side) => Array.from({ length: each }, () => side))
  const drop = dropPigs(cells, objects, sides, { mirrored, teams: setUp.sides.length }, rand)
  const squads = setUp.sides.map((mine, side) =>
    setUpSquad(
      mine,
      Array.from({ length: each }, (_, slot) => {
        const listed = side * each + slot
        const pig = drop.pigs[listed]
        return {
          x: pig.x,
          z: pig.z,
          heading: (-pig.turn / TURN) * Math.PI * 2,
          pigClass: mine.pigs[slot].rank,
          listed,
          fallback: NO_FALLBACK,
          startsInside: false
        }
      })
    )
  )
  return { squads, drop }
}
