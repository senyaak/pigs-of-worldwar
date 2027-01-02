// A PIG OF THE BATTLE AS A THROWN LOB MEETS IT (lib/game/lobPig.ts): out of the
// physics, on its feet, or in the air with a flight to push.

import type { Pig } from '../game'
import type { AwakeMover, PigBody } from '../lobPig'
import type { LocomotionState } from '../locomotion'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { flightOf } from './flight'
import { touchProjectile } from './flightTouch'

const inTheAir = (flight: LocomotionState, lostCanopy: boolean): AwakeMover => ({
  velocity() {
    const { airborne } = flight
    return airborne === null ? { x: 0, y: 0, z: 0 } : { x: airborne.vx, y: airborne.vy, z: airborne.vz }
  },
  material: () => flight.bounciness,
  struck(velocity) {
    const { airborne } = flight
    if (airborne === null) return
    airborne.vx = velocity.x
    airborne.vy = velocity.y
    airborne.vz = velocity.z
    // `Pig::OnHit` runs the first of its arms that is up and no other: a canopy's
    // (0x4776B4 → 0x47788A) has been this touch's already.
    if (!lostCanopy) touchProjectile(flight)
  }
})

/**
 * This pig's body, or null when it is out of the physics: `outOfPhysics`, a jetpack's
 * rider (0x47C877), and one an airship has let go that has touched nothing yet (bit 0
 * of `[body+0x44]` up, 0x4716A5..0x4716AB).
 */
export const pigMetByLob = (core: BattleCore, pig: Pig, lostCanopy: boolean): PigBody | null => {
  if (outOfPhysics(core)(pig) || core.jetpack.rides(pig)) return null
  const flight = flightOf(core, pig)
  if (flight === null) return { awake: null }
  if (flight.airborne !== null && flight.airborne.dropped === true && !flight.airborne.touched) return null
  return { awake: inTheAir(flight, lostCanopy) }
}
