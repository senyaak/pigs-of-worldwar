// A PIG IN THE AIR MEETS ANOTHER PIG: it bounces off its side, bounces on its head, and
// is thrown off that head the moment it lands or comes to rest there. The pig met never
// moves unless it is in the air itself.
//
// `[exe]` `movement/pig-lands-on-pig.md`, `movement/pig-contact.md` in the disasm repo.
// Every frame the boxes of the two touch is one contact (0x407880), answered twice:
//
// 1. the physics writes the velocity (0x411C90). A pig on its feet is asleep, a body
//    that does not move, met with the flying pig's own pair squared
//    (0x411CC2..0x411D1F); one in the air is awake and takes its half of the impulse
//    (0x411D24..0x41204B). Two in the air are tested once, by the later built
//    (0x406F2F..0x406F3D);
// 2. `Pig::OnHit` is called on the flying pig, then on the one it met (0x4A8B4C,
//    0x4A8B5D). The flying one asks the gate 0x479AD0: the other not in the air, and
//    touched on a face that looks up. Past it, it is thrown off
//    (0x477807..0x47787F). The other's call does nothing (0x4778A1), unless it is
//    walking home (lib/game/battle/homeThrow.ts).
//
// A contact never cuts a frame of the flight short. The ground is asked at the end of
// every frame a pig is up, another pig in the way or not: the sweep that finds the pigs
// takes the landscape last (0x416896, 0x4076E6). So two that lie against each other on
// free ground each come to rest by it, under 25 (0x4711D8), whatever they do to each
// other (#1736).
//
// A contact writes no position, so the two overlap by whatever the step carried them,
// as in the exe; the lift at the end of a landing alone moves the body (0x4709E1,
// 0x4715C2).
//
// `[gap]` A pig under a canopy, met in the air, is passed over (#1586), and so is one on
// a jetpack (#776).
// `[gap]` This is the flyer's own sweep; a walker's step into a flyer built earlier is #1652.

import { approachOf } from '../approach'
import type { Approach } from '../approach'
import { BOUNCE_CUTOFF, FREE } from '../ballistics'
import type { Velocity as Motion } from '../ballistics'
import { contactNormal } from '../boxContact'
import { LANDS_ON } from '../canopyContact'
import { landedOn } from '../canopyLanding'
import type { Pig } from '../game'
import { answerLanding, answerPlain } from '../landing'
import { liftClear } from '../liftClear'
import { knock } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { bodiesOverlap } from '../obstacles'
import { pigBoxOn } from '../pigBox'
import { MetKind, PIG_MASS, contactPair, respondPigToBody, respondToStill } from '../pigContact'
import { SPIN_UNITS } from '../spin'
import { OFF_A_PIG_SPEED, flingVelocity } from '../tumble'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { fling, flightOf } from './flight'
import { InTheAir, touchObject } from './flightTouch'
import { throwOff, touchDue } from './homeThrow'

/** The bearings the throw off a head is rolled over, one way only: `rand & 0xFF`
 * (0x477828), of a 4096 turn. */
const BEARINGS = 0x100

/** One contact, as the sweep queued it: before any answer has touched a velocity. */
interface Contact {
  met: Pig
  /** The flight of the pig met; null for one that is not in the air. */
  theirs: LocomotionState | null
  /** Out of the pig met, toward the flying one. */
  normal: Motion
  /** The length of the two's relative velocity (0x407A44), units a second… */
  speed: number
  /** …and its class: the pig met's LESS the flying one's (0x407976..0x40799B), so
   * one coming down on a pig at rest is never grazing. */
  approach: Approach
}

const motionIn = ({ airborne }: LocomotionState): Motion =>
  airborne === null ? { x: 0, y: 0, z: 0 } : { x: airborne.vx, y: airborne.vy, z: airborne.vz }

const moveAt = ({ airborne }: LocomotionState, to: Motion): void => {
  if (airborne !== null) knock(airborne, to)
}

/** The pigs whose boxes this one is in now and whose contact is due. */
const contactsOf = (core: BattleCore, flyer: Pig, flight: LocomotionState): Contact[] => {
  const { dropIn, game, jetpack, state } = core
  const out = outOfPhysics(core)
  const built = (pig: Pig): number => game.pigList.indexOf(pig.id)
  const own = motionIn(flight)
  const contacts: Contact[] = []
  for (const met of core.everyone()) {
    if (met === flyer || !bodiesOverlap(flyer.position, met.position)) continue
    if (out(met)) continue
    if (jetpack.holds(met) || dropIn.live().some(({ pig }) => pig === met)) continue
    const theirs = flightOf(core, met)
    if (theirs !== null && built(met) > built(flyer)) continue
    const normal = contactNormal(pigBoxOn(flyer.position), pigBoxOn(met.position))
    if (normal === null || !touchDue(state, `${met.id}:${flyer.id}`)) continue
    const other = theirs === null ? { x: 0, y: 0, z: 0 } : motionIn(theirs)
    const closing = { x: other.x - own.x, y: other.y - own.y, z: other.z - own.z }
    const speed = Math.hypot(closing.x, closing.y, closing.z)
    contacts.push({ met, theirs, normal, speed, approach: approachOf(closing) })
  }
  return contacts
}

/** The physics' answer (slot 8, 0x411C90). */
const respond = (flight: LocomotionState, { theirs, normal }: Contact): void => {
  if (theirs === null) {
    moveAt(flight, respondToStill(motionIn(flight), normal, contactPair(flight.bounciness, { kind: MetKind.Resting })))
    return
  }
  const [own, other] = respondPigToBody(
    { velocity: motionIn(flight), mass: PIG_MASS },
    { velocity: motionIn(theirs), mass: PIG_MASS },
    normal,
    contactPair(flight.bounciness, { kind: MetKind.Awake, material: theirs.bounciness })
  )
  moveAt(flight, own)
  moveAt(theirs, other)
}

/** Stopped on the other's head, and lifted clear of it and of everything else: what
 * `Pig::Land` and the settle both end in (0x4709E1, 0x4715C2). */
const stop = (core: BattleCore, pig: Pig, flight: LocomotionState): void => {
  const out = outOfPhysics(core)
  const others = core.everyone().filter((other) => other !== pig && !out(other))
  const { x, y, z } = pig.position
  const touching = (footY: number): boolean =>
    others.some((other) => bodiesOverlap({ x, y: footY, z }, other.position)) ||
    core.scenery.obstacles.blocks(x, z, footY, 0)
  pig.position = { x, y: liftClear(touching, y), z }
  flight.bounciness = FREE
}

/**
 * **Thrown off a head** (0x477807..0x47787F): 64 a frame at 45 degrees, SET, on the way
 * it faces and up to 255/4096 of a turn round from there, and turned to face it; one
 * roll. The pig under stays where it is and takes one point.
 */
const throwOffHead = (core: BattleCore, pig: Pig, flight: LocomotionState, under: Pig): void => {
  const turn = Math.floor(core.random() * BEARINGS)
  pig.heading += (turn / SPIN_UNITS) * 2 * Math.PI
  // Its flight goes on from where it was stopped. Not `fling`'s `from`, which is a
  // pig put out of a mount: this throw leaves a thrown climb going on.
  Object.assign(flight, pig.position, { heading: pig.heading })
  fling(core, pig, flingVelocity(OFF_A_PIG_SPEED, pig.heading))
  // The settle's byte is spent (0x477800).
  if (flight.airborne !== null) flight.airborne.gettingUp = false
  landedOn(under, core.training, core.emit, core.game.currentPig.id)
}

/** The flying pig's own `Pig::OnHit`. */
const answer = (core: BattleCore, pig: Pig, flight: LocomotionState, contact: Contact): void => {
  const { met, theirs, normal, speed, approach } = contact
  const { emit, query } = core
  const arm = touchObject(core, pig, flight, speed, approach)
  const { airborne } = flight
  // The gate, which an airship's drop never comes to.
  if (airborne === null || arm === InTheAir.Dropped || theirs !== null || -normal.y < LANDS_ON) return
  const landed = { speed, flying: arm === InTheAir.Flying, onObject: true, surface: query.tileType(pig.position.x, pig.position.z) }
  if (arm === InTheAir.Falling) {
    // `Pig::Land`, whatever the speed, and the throw at once (0x4775A6, 0x4775B7).
    stop(core, pig, flight)
    answerPlain(pig, landed, emit)
    throwOffHead(core, pig, flight, met)
    return
  }
  answerLanding(pig, flight, landed, emit)
  if (speed < BOUNCE_CUTOFF) {
    // The settle (0x47123D): at rest on the head, so thrown off it (0x4777F3).
    stop(core, pig, flight)
    flight.spin = 0
    throwOffHead(core, pig, flight, met)
    return
  }
  // It bounces on it, clip 39 (0x471247..0x471320).
  Object.assign(airborne, { bouncing: true, touched: true })
  // …but not one launched while getting up, which has the settle's byte already.
  if (airborne.gettingUp === true) throwOffHead(core, pig, flight, met)
}

/**
 * **Every pig that `flyer`, its flight just stepped, now touches.** All are swept and
 * answered by the physics before any handler runs, and the handlers take the last met
 * first (0x409D24..0x409D37).
 */
export const meetPigs = (core: BattleCore, flyer: Pig, flight: LocomotionState): void => {
  if (flight.airborne === null) return
  const contacts = contactsOf(core, flyer, flight)
  for (const contact of contacts) respond(flight, contact)
  for (const contact of contacts.reverse()) {
    const { met, theirs, speed, approach } = contact
    answer(core, flyer, flight, contact)
    if (theirs !== null) touchObject(core, met, theirs, speed, approach)
    // A landing's own point has ended the walk home by now (0x477874, 0x467C50).
    else if (core.walkHome.walking(met)) throwOff(core, met, flyer)
  }
}
