// THE AMBIENT AIRSHIP IN THE BATTLE — the one NORMAL MODE sends with nobody
// asking, held while it is in the air and flown a frame at a time
// (lib/game/ambientAirship.ts is the gate, the way in and the flight).
//
// Apart from the strike airships (lib/game/airships.ts) because everything else
// in the battle that reads those asks a thing this one never answers: it
// carries nobody, drops nothing, takes no camera and holds no turn
// (`objects/airship.md` § The two flights side by side). The one rule that
// counts both is the gate's own: none is sent while an airship of any sort is
// alive (0x4916B6, 0x4916BF), so it is handed how many strike airships are.
//
// The exe's step runs the mode machine first and the world after it
// (0x47FB35, 0x47FBD4, `scale/frame-rate.md`), and so does the engine's: the
// gate and the way in roll in the battle's frame (`pass`,
// lib/game/battle/ambientGate.ts), the flight in the world's (`update`,
// lib/game/engine.ts), whatever mode the battle is in.
//
// It never leaves: nothing but a hit ends it (0x49ABA1 → 0x49C850 → 0x49ABB9).
// Its body is in the physics (0x499ECA), so its box is one of the collision
// world's from the frame it is sent, moved with it every frame
// (lib/game/ambientBody.ts); a round stopped in it or a blast that reaches it
// takes its one point through the vehicle's TakeDamage (0x49A1F0,
// lib/game/hullDamage.ts), and on its next update — its flight's frame first,
// then the wreck test (0x49ABB4, 0x49ABB9) — it is gone, its box and its drone
// with it (0x49AFE5; the base destructor's stop, 0x4A7F0B,
// `objects/airship-drone-stop.md`). What the wreck arm does in between — its
// bang, its blast, its streamer and its crate — is lib/game/ambientWreck.ts.
//
// What whoever draws it needs is `view`, the snapshot's `ambient`; its drone is
// the `drone` event the strike airships' is, named apart from theirs
// (`FIRST_NAME`).
//
// Pure, seconds, like the rest of lib/game.

import { ambientRoll, sendAmbient, sendsAmbient, stepAmbient } from './ambientAirship'
import type { AmbientAirship } from './ambientAirship'
import { ambientBox, ambientHealth, ambientPose, standingAmbient } from './ambientBody'
import type { AirshipView } from './airships'
import { FRAME_SECONDS } from './ballistics'
import { roundOnHull, takeDamage } from './hullDamage'
import type { HullHealth, Hulls } from './hullDamage'
import type { ObstacleField } from './obstacles'
import type { Point } from './pose'
import { DAMAGE_UNIT } from './projectile'
import type { Emit } from './events'
import { exeRand } from './random'
import type { Random } from './random'
import { headingOfYaw } from './targeting'

/** The ambient airship as whoever draws it needs it: a strike airship's view
 * and the bank its flight rolls the hull by. */
export interface AmbientView extends AirshipView {
  /** The ROLL about the hull's own forward axis after its yaw, 4096ths, game
   * space (Y-down): a positive one lifts its +z side, as lib/game/hullFrame.ts
   * counts a hull's. The exe's `0x4A9660(−heading, 2·bank, 0)` (0x49CB25) is
   * `Ry(−heading) · Rx(2·bank)` in its own y-up world
   * (`movement/turned-bodies.md`, the builders in
   * `weapons/fire/projectile-pose.md`); flipped once into Y-down
   * (docs/facts/space-and-scale.md) the Rx turns the other way, so the hull's
   * +z side — the inside of its turn, the heading only growing (0x49CAA7) —
   * goes DOWN: it banks into its turns. */
  roll: number
}

/** The first ambient airship's name, its view's `id` and its drone's `ship`.
 * The strike airships count theirs up from 0 (lib/game/airships.ts), so the
 * ambient ones count DOWN from here and the two never share a loop or a
 * tween: a strike can be called under one. */
const FIRST_NAME = -1

export interface AmbientSky {
  /** The map's highest ground, game Y-down — the exe's ceiling `[map+0x30]`
   * (lib/game/terrain.ts, `TerrainQuery.peak`). */
  ceiling: number
  /** The battle is played between machines: `[game+0x320]` (0x4916A3). */
  networkGame: boolean
  /** How many strike airships are in the air (lib/game/airships.ts). */
  strikes(): number
  /** The battle's one stream (lib/game/random.ts). */
  random: Random
  /** The collision world its box is put in, moved through and taken out of
   * (lib/game/obstacles.ts). */
  boxes: Pick<ObstacleField, 'add' | 'moveTo' | 'discard'>
  /** Its wreck arm, at its body, once it is off every list: the bang, the blast,
   * the streamer and the crate (lib/game/ambientWreck.ts). */
  wreck(at: Point): void
}

export interface AmbientAirships {
  /** `delta` of NORMAL MODE gone by: the gate, once for every exe frame of it,
   * and the airship it sends (0x491699..0x4916D5). `charging` is the fire
   * gauge, `[game+0x4E4]`. */
  pass(delta: number, charging: boolean): void
  /** Fly it, a whole exe frame at a time (0x49C850), and take it away on the
   * frame after it is downed (0x49ABB9..0x49AFE5). */
  update(delta: number): void
  /** The one in the air, or null. */
  flight(): Readonly<AmbientAirship> | null
  /** …as whoever draws it needs it, or null: where it is, its heading in this
   * engine's terms and its roll. */
  view(): AmbientView | null
  /** The one in the air as a blast meets it, the way a ground hull is
   * (lib/game/hullDamage.ts, `Hulls.standing`): none, or one, downed or not. */
  standing: Hulls['standing']
  /** A blast's share reached it: `Vehicle::OnHit` 0x49C650, the same as a
   * ground hull's (`Hulls.blasted`) — TakeDamage with the share cut to points,
   * and the clang on every blast that reaches it (0x49C744). */
  blasted: Hulls['blasted']
  /** A round stopped in the box with this id: the row's whole damage for the
   * gun kinds (`roundOnHull`, 0x43832D), as a ground hull takes it. */
  shot: Hulls['shot']
  /** …and a fire-rain droplet that ended on it (`Hulls.hurt`). */
  hurt: Hulls['hurt']
}

export function createAmbientAirships(
  { ceiling, networkGame, strikes, random, boxes, wreck }: AmbientSky,
  emit: Emit
): AmbientAirships {
  const rand = exeRand(random)
  let ship: AmbientAirship | null = null
  /** Its health, `[veh+0x4C]`, and whether it is downed, `[veh+0x170] = 3`. */
  let health: HullHealth | null = null
  /** The name of the one in the air (`FIRST_NAME`), and of the next. */
  let id = FIRST_NAME
  let next = FIRST_NAME
  /** Time of NORMAL MODE not yet put to the gate, against `FRAME_SECONDS`. */
  let offered = 0
  /** …and time it has not flown yet. */
  let carry = 0

  /** One frame of its flight, and its drone announced when the frame moved it:
   * `EN_BIP` started at volume 0 and pitch 112 on the step its ramp reaches
   * 0x18, then each step of the fade (0x49C8FB..0x49C950) — the strike
   * airships' event (lib/game/airships.ts, `tune`). Its box goes where the
   * frame took it. */
  const frame = (flying: AmbientAirship): void => {
    const was = { playing: flying.playing, volume: flying.volume, pitch: flying.pitch }
    stepAmbient(flying, rand)
    boxes.moveTo(id, ambientPose(flying))
    if (flying.playing === was.playing && flying.volume === was.volume && flying.pitch === was.pitch) return
    emit({ kind: 'drone', ship: id, playing: flying.playing, volume: flying.volume, pitch: flying.pitch })
  }

  /**
   * **Downed, it goes**: the wreck test after the flight (0x49ABB9) finds state
   * 3 and the arm ends `[veh+0x31] = 1` (0x49AFE5); the world step deletes it in
   * the same pass (0x4A8985..0x4A899F), its body and box with it
   * (`objects/vehicle-wreck.md` § The destructor), and the object base's
   * destructor stops its drone, whose handle it keeps in `[veh+0x20]`
   * (0x4A7F02..0x4A7F0B, `objects/airship-drone-stop.md`). The count the gate
   * reads drops with it (0x49A0EA): the next one may come.
   *
   * What the arm does before that is `wreck` (lib/game/ambientWreck.ts): its
   * blast and its streamer are effects that sweep on their own first update,
   * after the walk has deleted the hull, so it is told only once the airship
   * and its box are off every list — the blast meets neither.
   */
  const go = (flying: AmbientAirship): void => {
    const at = { x: flying.x, y: flying.y, z: flying.z }
    boxes.discard(id)
    ship = null
    health = null
    carry = 0
    wreck(at)
    if (flying.playing) emit({ kind: 'drone', ship: id, playing: false, volume: flying.volume, pitch: flying.pitch })
  }

  /** TakeDamage (lib/game/hullDamage.ts, `takeDamage`), its number over the
   * airship when it floats one (0x49A20E). */
  const take = (at: Readonly<AmbientAirship>, hull: HullHealth, amount: number): void => {
    if (!takeDamage(hull, amount, false)) return
    emit({ kind: 'damaged', at: { x: at.x, y: at.y, z: at.z }, amount: amount / DAMAGE_UNIT, structure: true })
  }
  const hurt = (hit: HullHealth['id'], amount: number): void => {
    if (ship === null || health === null || hit !== id) return
    take(ship, health, amount)
  }

  return {
    pass(delta, charging) {
      offered += delta
      while (offered >= FRAME_SECONDS) {
        offered -= FRAME_SECONDS
        const alive = strikes() + (ship === null ? 0 : 1)
        if (!sendsAmbient(charging, networkGame, alive, rand)) continue
        ship = sendAmbient(ceiling, rand)
        id = next--
        health = ambientHealth(id)
        // Its body is built in the physics (0x47079B, 0x499ECA).
        boxes.add(ambientBox(ship, id))
        // The world's half of this very step flies its first frame.
        carry = FRAME_SECONDS
      }
    },
    update(delta) {
      carry += delta
      while (ship !== null && carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        const flying = ship
        frame(flying)
        if (health !== null && health.wrecked) go(flying)
      }
      if (ship === null) carry = 0
    },
    flight: () => ship,
    view: () =>
      ship === null
        ? null
        : {
            id,
            x: ship.x,
            y: ship.y,
            z: ship.z,
            heading: headingOfYaw(ship.heading),
            roll: -ambientRoll(ship)
          },
    standing: () => (ship === null || health === null ? [] : [standingAmbient(ship, health)]),
    blasted(one, amount) {
      if (ship === null || health === null || one.hull.id !== id) return
      take(ship, health, amount)
      emit({ kind: 'clanged', at: { ...one.at } })
    },
    shot(hit, skill) {
      const amount = roundOnHull(skill)
      if (amount !== null) hurt(hit, amount)
    },
    hurt
  }
}
