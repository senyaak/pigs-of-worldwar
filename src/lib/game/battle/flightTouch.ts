// WHAT A PIG IN THE AIR MAKES OF ANY OBJECT IT TOUCHES, before it is asked whether it
// has come down on it: the heads of `Pig::OnHit`'s airborne arms
// (`movement/pig-onhit.md` in the disasm repo, 0x47753C..0x477897). The velocity is
// the physics', written already.

import { Approach } from '../approach'
import { FRAME_SECONDS } from '../ballistics'
import { slamOnObject } from '../falling'
import type { Pig } from '../game'
import { answerPlain } from '../landing'
import { isFlying } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { touched } from '../pigContact'
import { halveSpin } from '../spin'
import type { BattleCore } from './core'

/** The count of frames up that a jump or a plain fall is put back to (0x477558). */
export const JUMP_TOUCHED = 3 * FRAME_SECONDS

/** Which of the airborne arms answered. */
export enum InTheAir {
  /** A jump or a plain fall, `[pig+0x1FD]`. */
  Falling,
  /** Thrown, `[pig+0x21C]`. */
  Flying,
  /** Let go by an airship and touching its first thing, `[pig+0x224]`. */
  Dropped
}

/**
 * One contact with an object at `speed`, units a second, the length of the two's
 * relative velocity:
 *
 * - a jump or a plain fall loses the push it has not had yet, and counts its frames up
 *   from 3 again (0x47754B..0x477558);
 * - a FLYING pig's spin is halved, a slam is charged over 250 a frame when it is not
 *   grazing, and its pair is stepped (0x4776D2..0x47777A);
 * - one an airship let go is a FLYING pig from here on, with a landing's dust and noise
 *   (0x471A10, 0x470C70 at 0x47788A..0x477893).
 */
export const touchObject = (
  { emit, query, training }: BattleCore,
  pig: Pig,
  flight: LocomotionState,
  speed: number,
  approach: Approach
): InTheAir | null => {
  const { airborne } = flight
  if (airborne === null) return null
  if (airborne.dropped === true && !airborne.touched) {
    airborne.dropped = false
    const { x, z } = pig.position
    answerPlain(pig, { speed, flying: false, onObject: true, surface: query.tileType(x, z) }, emit)
    return InTheAir.Dropped
  }
  const arm = answerInTheAir(flight, airborne)
  if (arm === InTheAir.Flying && approach !== Approach.Grazing) slamOnObject(pig, speed, training, emit)
  return arm
}

/**
 * …and with a PROJECTILE: the same arms, but the fall damage is passed over for
 * that toucher (0x4776EF), so whatever its speed the pig takes nothing.
 */
export const touchProjectile = (flight: LocomotionState): void => {
  if (flight.airborne !== null) answerInTheAir(flight, flight.airborne)
}

const answerInTheAir = (
  flight: LocomotionState,
  airborne: NonNullable<LocomotionState['airborne']>
): InTheAir.Falling | InTheAir.Flying => {
  if (!isFlying(airborne)) {
    airborne.pushIn = null
    airborne.aloft = JUMP_TOUCHED
    return InTheAir.Falling
  }
  flight.spin = halveSpin(flight.spin)
  flight.bounciness = touched(flight.bounciness, false)
  return InTheAir.Flying
}
