// A PIG WALKING HOME THROWS THE PIG IT MEETS: whichever of the two ran into the
// other, the walking one stays up and walks on, and the other is thrown away from
// it and loses a point — with its turn, if it was the acting pig.
//
// `[exe]` `movement/walk-contacts.md`, `movement/pig-onhit.md`: the same arm of
// `Pig::OnHit` that tosses a hull (lib/game/battle/toss.ts), taken by a pig in state
// 2 for any body of the moving class but a projectile (0x4773AD..0x477539). It asks
// nothing about the pig met and keeps no count, so one in the air is thrown again and
// every touch is another throw and another point. Two pigs neither of which walks
// home do nothing to each other (0x4778A1). Three things deliver a touch:
//
// - the walking pig's own step into the other (0x46B753; `runIntoPigs`, out of
//   lib/game/walkHome.ts);
// - the other's own step into it, driven or mad (`stepIntoWalkers`, out of
//   lib/game/battle/driving.ts and lib/game/madRun.ts);
// - the other's flight into it (0x416896; `flyIntoWalker`, out of
//   lib/game/tumble.ts).
//
// Of two walking home the one stepped into is thrown: its blow ends its walk
// (0x467C50) before its own arm is asked (0x4A8B4C, 0x4A8B5D), so it throws nothing
// back. That falls out of `walkHome.struck` here too.

import { FRAME_SECONDS, fromExeSpeed } from '../ballistics'
import { originY } from '../body'
import { contactNormal } from '../boxContact'
import { LANDS_ON } from '../canopyContact'
import type { Pig } from '../game'
import { hurtPig, isDead } from '../health'
import type { LocomotionState } from '../locomotion'
import { bodiesOverlap } from '../obstacles'
import { pigBoxOn } from '../pigBox'
import type { Point } from '../pose'
import { DAMAGE_UNIT } from '../projectile'
import { halveSpin } from '../spin'
import { flingVelocity } from '../tumble'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { climbingIn } from './doorCut'
import { fling } from './flight'
import type { BattleState, HomePair } from './state'

/** The throw: 0x40 a frame at 45°, SET over whatever the pig met was doing
 * (0x47751F). */
export const HOME_THROW_SPEED = fromExeSpeed(0x40)

/** What it takes, in 128ths: `TakeDamage(0x80, 0)`, one point (0x47752F). */
export const HOME_THROW_DAMAGE = 0x80

/** The speed under which a thrown pig's touch settles it: 25 a frame (0x4711D8). */
const SETTLES_UNDER = fromExeSpeed(25)

/** One exe frame on the battle's clock, which counts hundredths. */
const FRAME_ON_CLOCK = FRAME_SECONDS * 100

/** `walker` throws `other`: away from it, a point down unless it is dead — a corpse
 * still lying is thrown and `TakeDamage` refuses it (0x467AC9..0x467AE4). */
const throwOff = (core: BattleCore, walker: Pig, other: Pig): void => {
  const { corpses, emit, game, state, training, tumbles } = core
  const bearing = Math.atan2(other.position.x - walker.position.x, other.position.z - walker.position.z)
  const velocity = flingVelocity(HOME_THROW_SPEED, bearing)
  const flight = other === game.currentPig ? state.loco : tumbles.flight(other)
  if (flight !== undefined && flight.airborne !== null) {
    // Awake already: its velocity alone is written, and a jump stays a jump.
    Object.assign(flight.airborne, velocity)
  } else {
    if (isDead(other)) corpses.wake(other)
    // Woken off its feet, its own next update makes it FLYING in clip 38
    // (0x46D1A2..0x46D1EE).
    fling(core, other, velocity)
  }
  if (isDead(other)) return
  const amount = HOME_THROW_DAMAGE / DAMAGE_UNIT
  const { x, y, z } = other.position
  const outcome = hurtPig(other, amount, training, emit)
  // Cause 0, a blow: it ends the acting pig's turn (0x467C56..0x467C6B;
  // lib/game/battle/listeners.ts).
  emit({ kind: 'damaged', at: { x, y: originY(y, other.body), z }, amount, pig: other.id, blow: true })
  if (outcome === 'gibbed') emit({ kind: 'killed', pig: other.id, by: game.currentPig.id, gibbed: true })
}

/** Whether a contact of this pair is due, which the exe finds once a frame while they touch: the
 * remake's smaller steps inside a frame are the same touch. The next is due a frame
 * after this one WAS due, not after the step that met it, so the part of a step it
 * came late by is not lost. A pair met half a frame late or more had parted, a step
 * being shorter than that, and counts from now. */
export const touchDue = ({ clock, homeTouches }: Pick<BattleState, 'clock' | 'homeTouches'>, pair: HomePair): boolean => {
  const due = homeTouches.get(pair) ?? clock
  const late = clock - due
  if (late < -1e-6) return false
  homeTouches.set(pair, (late < FRAME_ON_CLOCK / 2 ? due : clock) + FRAME_ON_CLOCK)
  return true
}

/** One contact of the two. Answers whether it threw. */
const touch = (core: BattleCore, walker: Pig, other: Pig): boolean => {
  if (!touchDue(core.state, `${walker.id}:${other.id}`)) return false
  throwOff(core, walker, other)
  return true
}

/**
 * **A pig walking home steps into another**: `at` is where its step is about to put
 * it, feet at the height they have, before anything in the way is asked.
 *
 * One on its feet is asleep in the physics and always met. One in the air is awake,
 * and the step passes over an awake body built after the walking one (0x40736B,
 * 0x407387..0x407395): that pig's own flight finds it instead. The pigs are built in
 * the order of the map's markers (`Game.pigList`).
 *
 * `[gap]` A pig under a canopy, or on a jetpack, is passed over: what it comes down
 * on is its descent's (lib/game/canopyLanding.ts), and its side touching a walking
 * pig is not built (#1586).
 */
export const runIntoPigs = (core: BattleCore, walker: Pig, at: Point): void => {
  const { dropIn, game, jetpack, state, tumbles } = core
  const out = outOfPhysics(core)
  const built = (pig: Pig): number => game.pigList.indexOf(pig.id)
  const aloft = (pig: Pig): boolean => (pig === game.currentPig ? state.loco.airborne !== null : tumbles.aloft(pig))
  for (const other of core.everyone()) {
    if (other === walker || !bodiesOverlap(at, other.position)) continue
    if (out(other) || climbingIn(core, other)) continue
    if (jetpack.holds(other) || dropIn.live().some(({ pig }) => pig === other)) continue
    if (aloft(other) && built(other) > built(walker)) continue
    touch(core, walker, other)
  }
}

/**
 * **A pig on its feet steps into one walking home**, `at` the spot its step was made
 * for. Asked once the step is answered: the throw is taken at its next update.
 */
export const stepIntoWalkers = (core: BattleCore, mover: Pig, at: Point): void => {
  const { walkHome } = core
  // On its own way home it is the one that throws (`runIntoPigs`).
  if (walkHome.walking(mover)) return
  for (const walker of core.everyone()) {
    if (walker === mover || !walkHome.walking(walker)) continue
    if (bodiesOverlap(at, walker.position)) touch(core, walker, mover)
  }
}

/** Whether this touch lands the flyer on the other's top: from a jump or a plain
 * fall at any speed, thrown only once it is slow enough to settle
 * (`movement/pig-lands-on-pig.md`, 0x4711D8). */
const comesDownOn = (flyer: Pig, flight: LocomotionState, under: Pig): boolean => {
  const { airborne } = flight
  if (airborne === null) return false
  const normal = contactNormal(pigBoxOn(flyer.position), pigBoxOn(under.position))
  if (normal === null || -normal.y < LANDS_ON) return false
  return airborne.hurled !== true || Math.hypot(airborne.vx, airborne.vy, airborne.vz) < SETTLES_UNDER
}

/**
 * **A pig in the air runs into one walking home**, which throws it, on every frame
 * they touch. Answers whether the meeting is the walking pig's: a landing on its top
 * is not, since the landing's own point ends its walk first (0x477874, 0x467C50).
 */
export const flyIntoWalker = (core: BattleCore, flyer: Pig, flight: LocomotionState, met: Pig): boolean => {
  if (!core.walkHome.walking(met) || comesDownOn(flyer, flight, met)) return false
  // The flyer's own call halves its spin (0x4776D2..0x4776DF).
  if (touch(core, met, flyer)) flight.spin = halveSpin(flight.spin)
  return true
}
