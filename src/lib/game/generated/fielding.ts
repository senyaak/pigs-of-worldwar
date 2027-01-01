// Who a generated level fields, and where: every side that was set up, its
// pigs dropped on free tiles of the made ground, and the crates on the tiles
// the pigs left free.
//
// `[exe]` `parachute/drop-heights.md` (the row 0x4A696D) and
// `objects/gen-objects.md` § The pigs: on map id 0x35 and up the loader takes
// 0x4A6322 → 0x4A680A → 0x4A68D0, which adds to every team as many pigs as
// 0x450AB0 says (`pigsPerSide`), side after side, and then hands the whole list
// to 0x453980 (0x4A69A8), the drop (`pigDrop.ts`). Its x, y and z are the body's
// at the tile's centre, the ground plus the box's half-height (0x453ECE..0x453ED7).
//
// `parachute/generated-drop.md`: the pig stands there under a canopy and the
// first step lands it (`DropLift.Placed`). It is made with yaw 0 (0x4A6946), and
// the random turn drawn for it is thrown away: `Pig::Turn` leaves a pig under a
// canopy alone (0x46AF38..0x46AF41). So every pig faces the map's +x. The turn is
// the yaw of the spawn point its side keeps (0x453F53..0x453F58), where a pig of
// a death match comes back.
//
// The crates come last, on the drop's busy grid and the same stream (0x453F8A..
// 0x453F9B, `crates.ts`), so they move no pig.
//
// Pure: the made ground's cells, its large objects, the sides and a stream in,
// the squads and every object on the ground out.

import type { MapObject } from '../../formats/pog'
import type { Game } from '../game'
import type { MapCells } from '../mapCells'
import { NO_FALLBACK } from '../fallbackSpot'
import { DropLift } from '../parachute'
import { pigsPerSide } from '../multiPlayerFielding'
import { setUpSquad } from '../muster'
import type { MultiPlayerSides, Squad } from '../muster'
import type { RespawnStore } from '../respawnPoints'
import { headingOfYaw } from '../targeting'
import type { CrtRand } from './crtRand'
import { crateRecords, placeCrates } from './crates'
import { dropPigs } from './pigDrop'
import type { PigDrop } from './pigDrop'

/** The yaw every pig is made with (0x4A6946). */
const MADE_YAW = 0

export interface GeneratedFielding {
  squads: Squad[]
  drop: PigDrop
  /** The large objects and, after them, the crates. */
  objects: MapObject[]
  /** Each side's spawn points, its own pigs' spots in the list's order
   * (0x453F1C..0x453F64). */
  stores: RespawnStore[]
}

/** The sides on the generated level, as many pigs each as FIELD CONDITIONS'
 * PIGS row gives, and `pickUps` × 5 crates: `mirrored` is the level's
 * `[0x52075C]`, `pickUps` its `[0x52076C]`. */
export function fieldGenerated(
  cells: MapCells,
  objects: readonly MapObject[],
  setUp: MultiPlayerSides,
  { mirrored, pickUps }: { mirrored: boolean; pickUps: number },
  rand: CrtRand
): GeneratedFielding {
  const each = pigsPerSide(setUp.sides.length as Game['playerCount'], setUp.pigs)
  const sides = setUp.sides.flatMap((_, side) => Array.from({ length: each }, () => side))
  const drop = dropPigs(cells, objects, sides, { mirrored, teams: setUp.sides.length }, rand)
  const lastId = objects.reduce((most, { id }) => Math.max(most, id), 0)
  const crates = crateRecords(placeCrates(cells, drop.busy, pickUps, rand), lastId + 1)
  const squads = setUp.sides.map((mine, side) =>
    setUpSquad(
      mine,
      Array.from({ length: each }, (_, slot) => {
        const listed = side * each + slot
        const pig = drop.pigs[listed]
        return {
          x: pig.x,
          z: pig.z,
          heading: headingOfYaw(MADE_YAW),
          pigClass: mine.pigs[slot].rank,
          listed,
          fallback: NO_FALLBACK,
          drop: DropLift.Placed,
          startsInside: false
        }
      })
    )
  )
  const stores = setUp.sides.map((_, side) => {
    const spots = drop.pigs.slice(side * each, (side + 1) * each)
    return {
      points: spots.map(({ x, standing, z, turn }) => ({ x, y: standing, z, yaw: turn })),
      taken: spots.map(() => false)
    }
  })
  return { squads, drop, objects: [...objects, ...crates], stores }
}
