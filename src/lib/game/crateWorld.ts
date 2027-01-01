// What the battle is to a pickup that is awake (lib/game/wokenCrates.ts): where the
// others lie, which of them a blast can throw, what is at rest near one in the air,
// and who takes it.
//
// Glue over the modules that own each of those; the sources are theirs.

import type { AirDrops, Descent } from './airDrop'
import { FRAME_SECONDS } from './ballistics'
import type { Pig } from './game'
import type { Building, Indoors } from './indoors'
import type { MedalSpins, MedalWorld } from './medalSpins'
import type { Obstacle } from './obstacles'
import { orientedOf } from './obstacles'
import { PickupModel } from './pickupModel'
import { propBoxAt } from './propBody'
import type { Scenery } from './scenery'
import type { CrateSolid, PickupBody, WokenCrateWorld } from './wokenCrates'

export interface CrateBattle extends Pick<WokenCrateWorld, 'ground' | 'isWater' | 'pigs' | 'rand' | 'metVehicle'> {
  scenery: Scenery
  airDrops: Pick<AirDrops, 'live' | 'taken' | 'touched'>
  /** The buildings and the vehicles, one of which may be in the air. */
  mounts(): ReturnType<Indoors['all']>
  /** The ambient airship's body in the collision world, or null with none in the air
   * (lib/game/ambientAirships.ts). */
  airship(): Building['id'] | null
  /** The breakables awake (lib/game/wokenPieces.ts). */
  loose(): readonly Pick<Obstacle, 'id'>[]
  /** Every pig of the battle. */
  everyone(): readonly Pig[]
  /** Whether the machine plays this pig's side. */
  computer(pig: Pig): boolean
  /** It goes up where it is (lib/game/pickupBlow.ts). */
  blow(id: PickupBody['id']): void
  /** This pig's touch has tossed it, a drum under its parachute (lib/game/drumToss.ts). */
  tossed(id: PickupBody['id'], pig: Pig): boolean
  /** The medal's own arm (lib/game/medalSpins.ts). */
  medals(): Pick<MedalSpins, 'spin'>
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
  const { scenery, airDrops, ground, isWater, pigs, rand, metVehicle } = battle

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
    metVehicle,
    bodyOf(id) {
      const body = scenery.bodyOf(id)
      const descent = descentOf(id)
      return body === null || descent === undefined ? body : inTheAir(body, descent)
    },
    sweepable: () => bodiesOf(battle),
    solids(at, reach) {
      const awake = new Set(battle.loose().map((one) => one.id))
      const buildings = new Set<Obstacle['id']>()
      const vehicles = new Set<Obstacle['id']>()
      const airship = battle.airship()
      if (airship !== null) vehicles.add(airship)
      for (const { id, mount, flight } of battle.mounts()) {
        if (mount === 'building') buildings.add(id)
        else if (flight !== null) awake.add(id)
        else vehicles.add(id)
      }
      const lying = scenery.lying().filter(({ id }) => descentOf(id) === undefined)
      // The drums stand in the collision world too: met once, by the body they have
      // here.
      const pickups = new Set(scenery.lying().map(({ id }) => id))
      const boxes = scenery.obstacles
        .around(at.x, at.z, reach)
        .filter(({ id }) => !awake.has(id) && !pickups.has(id) && !scenery.awake(id))
        .map(
          (box): CrateSolid => ({
            box: orientedOf(box),
            building: buildings.has(box.id),
            vehicle: vehicles.has(box.id) ? box.id : null
          })
        )
      const crates = lying.map(
        ({ at: pose, half }): CrateSolid => ({ box: propBoxAt(pose, half), building: false, vehicle: null })
      )
      // The sweep's own pre-test, the two corner radii (0x406A2D).
      return [...boxes, ...crates].filter(
        ({ box: { centre, half } }) =>
          Math.hypot(centre.x - at.x, centre.y - at.y, centre.z - at.z) <= reach + Math.hypot(...half)
      )
    },
    woke(id) {
      const descent = descentOf(id)
      const body = scenery.bodyOf(id)
      scenery.lift(id)
      if (descent === undefined || body === null) return 0
      // The blast's contact is a touch as any body's is, queued ahead of its push
      // (0x40A296; 0x4665B1).
      airDrops.touched(id)
      airDrops.taken(id)
      // Where its fall had got to is where it now is, ahead of its first step too.
      scenery.place(inTheAir(body, descent))
      return descent.drop.vy * FRAME_SECONDS
    },
    moved: (body) => scenery.place(body),
    touched: (id) => scenery.touched(id),
    met(id, met) {
      const pig = battle.everyone().find((one) => one.id === met)
      if (pig === undefined) throw new Error(`crate ${id} met pig ${met}, who is in no squad`)
      if (battle.tossed(id, pig)) return true
      // Its first touch since it was sent under a canopy hands it over whatever the kit
      // (0x4665B1, 0x466690); any other's descent is over already.
      const how = { descending: airDrops.touched(id), computer: battle.computer(pig) }
      if (!scenery.metInPassing(pig, id, how)) return false
      airDrops.taken(id)
      return true
    },
    landed: (id) => scenery.land(id),
    sank: (id) => scenery.lose(id),
    blow: battle.blow,
    spin(id, body) {
      if (scenery.pickupModel(id) === PickupModel.Medal) battle.medals().spin(id, body)
    }
  }
}

/** …and to the medals that stand (lib/game/medalSpins.ts): every one on the map but those
 * awake, and but one sent down that nothing has touched yet. One touched on its way
 * down turns and bobs as it falls, where its fall has it. */
export function medalWorldOf({
  scenery,
  airDrops,
  ground
}: Pick<CrateBattle, 'scenery' | 'airDrops' | 'ground'>): MedalWorld {
  const descentOf = (id: PickupBody['id']): Descent | undefined => airDrops.live().find((one) => one.id === id)
  return {
    ground: ground.height,
    standing: () =>
      scenery.remaining().flatMap(({ id, kind }) => {
        if (kind !== 'point') return []
        const body = scenery.bodyOf(id)
        if (body === null) throw new Error(`the medal ${id} is on the map and has no body`)
        const descent = descentOf(id)
        if (descent === undefined) return [body]
        return descent.parachuting ? [] : [{ ...body, at: { ...body.at, y: descent.drop.y } }]
      }),
    place(body) {
      const descent = descentOf(body.id)
      if (descent === undefined) {
        scenery.place(body)
        return
      }
      descent.drop.y = body.at.y
      scenery.place({ ...body, at: { ...body.at, y: descent.ground } })
    }
  }
}
