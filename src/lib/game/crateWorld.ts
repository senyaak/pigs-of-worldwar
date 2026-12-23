// What the battle is to a pickup that is awake (lib/game/wokenCrates.ts): where the
// others lie, which of them a blast can throw, what is at rest near one in the air,
// and who takes it.
//
// Glue over the modules that own each of those; the sources are theirs.

import type { AirDrops, Descent } from './airDrop'
import { FRAME_SECONDS } from './ballistics'
import type { Pig } from './game'
import type { FlightBody } from './hullFlight'
import type { Indoors } from './indoors'
import type { Obstacle } from './obstacles'
import { orientedOf } from './obstacles'
import { propBoxAt } from './propBody'
import type { Scenery } from './scenery'
import type { PickupBody, WokenCrateWorld } from './wokenCrates'

export interface CrateBattle extends Pick<WokenCrateWorld, 'ground' | 'isWater' | 'pigs' | 'rand'> {
  scenery: Scenery
  airDrops: Pick<AirDrops, 'live' | 'taken' | 'touched'>
  /** The buildings and the vehicles, one of which may be in the air. */
  mounts(): ReturnType<Indoors['all']>
  /** The breakables awake (lib/game/wokenPieces.ts). */
  loose(): readonly Pick<Obstacle, 'id'>[]
  /** Every pig of the battle. */
  everyone(): readonly Pig[]
  /** Whether the machine plays this pig's side. */
  computer(pig: Pig): boolean
  /** It goes up where it is (lib/game/pickupBlow.ts). */
  blow(id: PickupBody['id']): void
}

/** The body of every pickup lying or coming down, `hung` under a canopy; one whose canopy
 * is gone where its fall has it, over where it was to rest. */
const bodiesOf = ({ scenery, airDrops }: Pick<CrateBattle, 'scenery' | 'airDrops'>): (PickupBody & { hung: boolean })[] =>
  scenery.lying().map((body) => {
    const descent = airDrops.live().find((one) => one.id === body.id)
    return descent === undefined
      ? { ...body, hung: false }
      : { ...body, at: { ...body.at, y: descent.drop.y }, hung: descent.drop.chute }
  })

export function crateWorldOf(battle: CrateBattle): WokenCrateWorld {
  const { scenery, airDrops, ground, isWater, pigs, rand } = battle

  const descentOf = (id: PickupBody['id']): Descent | undefined => airDrops.live().find((one) => one.id === id)
  /** One whose canopy is gone is where its fall has it, over where it was to rest. */
  const inTheAir = (body: PickupBody, descent: Descent): PickupBody => ({
    ...body,
    at: { ...body.at, y: descent.drop.y }
  })

  return {
    ground,
    isWater,
    pigs,
    rand,
    bodyOf(id) {
      const body = scenery.bodyOf(id)
      const descent = descentOf(id)
      return body === null || descent === undefined ? body : inTheAir(body, descent)
    },
    sweepable: () => bodiesOf(battle),
    solids(at, reach) {
      const awake = new Set(battle.loose().map((one) => one.id))
      const buildings = new Set<Obstacle['id']>()
      for (const { id, mount, flight } of battle.mounts()) {
        if (mount === 'building') buildings.add(id)
        else if (flight !== null) awake.add(id)
      }
      const lying = scenery.lying().filter(({ id }) => descentOf(id) === undefined)
      // The empty crates and the drums stand in the collision world too: met once, by
      // the body they have here.
      const pickups = new Set(scenery.lying().map(({ id }) => id))
      const boxes = scenery.obstacles
        .around(at.x, at.z, reach)
        .filter(({ id }) => !awake.has(id) && !pickups.has(id) && !scenery.awake(id))
        .map((box): FlightBody => ({ box: orientedOf(box), building: buildings.has(box.id) }))
      const crates = lying.map(({ at: pose, half }): FlightBody => ({ box: propBoxAt(pose, half), building: false }))
      // The sweep's own pre-test, the two corner radii (0x406A2D).
      return [...boxes, ...crates].filter(
        ({ box: { centre, half } }) =>
          Math.hypot(centre.x - at.x, centre.y - at.y, centre.z - at.z) <= reach + Math.hypot(...half)
      )
    },
    woke(id) {
      const descent = descentOf(id)
      scenery.lift(id)
      if (descent === undefined) return 0
      // The blast's contact is a touch as any body's is, queued ahead of its push
      // (0x40A296; 0x4665B1).
      airDrops.touched(id)
      airDrops.taken(id)
      return descent.drop.vy * FRAME_SECONDS
    },
    moved: (body) => scenery.place(body),
    touched: (id) => scenery.touched(id),
    met(id, met) {
      const pig = battle.everyone().find((one) => one.id === met)
      if (pig === undefined) throw new Error(`crate ${id} met pig ${met}, who is in no squad`)
      return scenery.metInPassing(pig, id, { descending: false, computer: battle.computer(pig) })
    },
    landed: (id) => scenery.land(id),
    sank: (id) => scenery.lose(id),
    blow: battle.blow
  }
}
