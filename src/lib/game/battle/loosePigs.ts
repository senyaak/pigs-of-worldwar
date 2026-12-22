// THE PIGS A LOOSE PIECE OF SCENERY MEETS (lib/game/wokenPieces.ts), and what the
// meeting does to each.
//
// `[exe]` `movement/prop-meets-pig.md`, the piece's slot 8 0x40FA10. A pig on its
// feet is asleep in the physics, so the piece comes off it as off a wall and the pig
// is neither moved nor hurt. A pig in the air is awake and takes its half of the
// impulse, and then hears of the contact as it does of any object it flies into
// (`Pig::OnHit`, 0x4776D2..0x47777A): its spin is halved and, once it is FLYING, its
// pair stepped and a slam charged.
//
// A pig perched on a piece that breaks or comes loose is found by that piece's nudge
// (0x4A9DE2), counts down as a piece does (0x46CD01..0x46CD1B), and drops.
//
// `[gap]` A pig under a canopy is passed over: its side against an object is #1586's.
// What a plain fall or a jump makes of the contact beside the halved spin, the frame
// count `[pig+0x20C]` put to 3 (0x47753C..0x477558), is not built, as it is not for an
// object at rest (lib/game/locomotion.ts, `bounceOff`).

import { Approach } from '../approach'
import { FRAME_SECONDS, fromExeSpeed } from '../ballistics'
import { slamOnObject } from '../falling'
import type { Pig } from '../game'
import { isDead } from '../health'
import { feetDownAt, isFlying } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { pigBoxOn } from '../pigBox'
import { touched } from '../pigContact'
import type { AwakeBody } from '../propBody'
import { halveSpin } from '../spin'
import type { PigNear } from '../wokenPieces'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { climbingIn } from './doorCut'
import { fling } from './flight'

/** This pig's flight, wherever it is stepped; null for one not in the air. */
const flightOf = ({ game, state, tumbles }: BattleCore, pig: Pig): LocomotionState | null => {
  const flight = pig === game.currentPig ? state.loco : tumbles.flight(pig)
  return flight === undefined || flight.airborne === null ? null : flight
}

const inTheAir = (core: BattleCore, pig: Pig, flight: LocomotionState): AwakeBody => ({
  velocity() {
    const { airborne } = flight
    if (airborne === null) return { x: 0, y: 0, z: 0 }
    return { x: airborne.vx * FRAME_SECONDS, y: airborne.vy * FRAME_SECONDS, z: airborne.vz * FRAME_SECONDS }
  },
  material: () => flight.bounciness,
  struck(velocity, speed, approach) {
    const { airborne } = flight
    if (airborne === null) return
    airborne.vx = fromExeSpeed(velocity.x)
    airborne.vy = fromExeSpeed(velocity.y)
    airborne.vz = fromExeSpeed(velocity.z)
    flight.spin = halveSpin(flight.spin)
    if (!isFlying(airborne)) return
    if (approach !== Approach.Grazing) slamOnObject(pig, fromExeSpeed(speed), core.training, core.emit)
    flight.bounciness = touched(flight.bounciness, false)
  }
})

/** Every pig whose body a loose piece can meet. */
export const pigsNearPieces = (core: BattleCore): PigNear[] => {
  const { dropIn, jetpack, query } = core
  const out = outOfPhysics(core)
  const canopied = new Set(dropIn.live().map(({ pig }) => pig))
  return core.everyone().flatMap((pig) => {
    if (out(pig) || climbingIn(core, pig) || jetpack.holds(pig) || canopied.has(pig)) return []
    const near = { id: pig.id, box: pigBoxOn(pig.position), building: false }
    const flight = flightOf(core, pig)
    if (flight !== null) return [{ ...near, perched: false, awake: inTheAir(core, pig, flight) }]
    const { x, y, z } = pig.position
    return [{ ...near, perched: !isDead(pig) && !feetDownAt(query, x, y, z) }]
  })
}

/** Its count has run out: thrown from rest, it falls (0x46CD1B, 0x46D1A2..0x46D1EE). */
export const dropPig = (core: BattleCore, id: Pig['id']): void => {
  const pig = core.everyone().find((one) => one.id === id)
  if (pig !== undefined) fling(core, pig, { vx: 0, vy: 0, vz: 0 })
}
