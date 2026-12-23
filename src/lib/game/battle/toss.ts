// A PIG WALKING HOME THROWS A HULL: whichever of the two ran into the other, the
// pig stays up and walks on, and the vehicle hops away from it and loses a point.
//
// `[exe]` `objects/hull-wake.md`. `Pig::OnHit` opens with the arm of a pig in state
// 2, the walk home from past the map's edge (0x4773AD..0x477539): whatever body of
// the moving class met it is woken, tossed (0x47751F) and hurt for 0x80
// (0x47752F), and the arm returns there, so the hull's ram is never reached. It
// keeps no count: every touch is another toss and another point (§ A second
// touch). Four things deliver one:
//
// - the hull's own gather, driven into the pig or settling (0x49E913; `tossFrom`,
//   out of lib/game/battle/hull.ts and lean.ts);
// - the pig's own step, into a hull parked or flying (0x46B753; `runIntoHull`,
//   out of lib/game/walkHome.ts);
// - the world step's sweep of a hull in the air (0x416896) and then, the toss
//   having moved nothing yet, that hull's airborne gather on the same frame
//   (0x49E86B): two points on a frame the world step finds the pig (`flyHulls`).
//
// The flight itself is lib/game/hullFlight.ts.

import { FRAME_SECONDS } from '../ballistics'
import { stepFree } from '../freeBody'
import type { Pig } from '../game'
import {
  betweenFrames,
  flightOnGround,
  flightPose,
  startHullFlight,
  stepHullFlight,
  toss,
  turnHullFlight
} from '../hullFlight'
import type { FlightBody, HullFlight } from '../hullFlight'
import { hullBoxOf, hullContacts, solidsNear } from '../hullBody'
import type { HullOthers, HullPose } from '../hullBody'
import { colliderBox, colliderPose } from '../hullCollider'
import { takeDamage } from '../hullDamage'
import { leanStep, leans } from '../hullLean'
import { boxHeight, setDownGround } from '../hullSetDown'
import type { Building } from '../indoors'
import { cellsOf } from '../mapCells'
import { overlap } from '../orientedBox'
import type { Vec } from '../orientedBox'
import { pigBoxAbout, pigBoxOn } from '../pigBox'
import { DAMAGE_UNIT } from '../projectile'
import { THROWN_LIMIT } from '../terrain'
import { HULL_SHAPES } from '../vehicles'
import { hullOthers } from './bodies'
import { ClockHold } from '../clockHold'
import type { BattleCore } from './core'
import { meetCrates } from './hullCrates'
import { scuffPieces } from './pieceBump'
import { walkingAway } from './wade'

/** What the touch takes off the hull, in 128ths: `TakeDamage(0x80, 0)`, one point
 * and its number (0x47752F, 0x49A20E). */
export const TOSS_DAMAGE = 0x80

/** Whether any hull is in the air: on the world's awake list, which every wait
 * for things to stop moving asks (0x415420, `turns/aftermath.md`). */
export const hullsAloft = (indoors: Pick<BattleCore['indoors'], 'all'>): boolean =>
  indoors.all().some((one) => one.flight !== null)

/** One touch of a pig walking home: the hull woken if it was asleep, thrown away
 * from the pig, and a point down. */
const tossHull = (core: BattleCore, one: Building, pig: Pig): HullFlight => {
  one.flight ??= startHullFlight(colliderPose(one))
  toss(one.flight, pig.position)
  const standing = core.hulls.standing().find((each) => each.hull.id === one.id)
  if (standing === undefined) throw new Error(`a hull ${one.id} on the map has no health`)
  if (takeDamage(standing.hull, TOSS_DAMAGE, false)) {
    core.emit({ kind: 'damaged', at: { ...standing.at }, amount: TOSS_DAMAGE / DAMAGE_UNIT, structure: true })
  }
  return one.flight
}

/**
 * The pigs walking home among those the hull's gather touched (`touched`, by id)
 * toss it, each in turn. Answers them: the rest of `touched` are the ram's
 * (lib/game/ram.ts).
 */
export const tossFrom = (core: BattleCore, one: Building, touched: readonly Pig['id'][]): Pig[] => {
  if (touched.length === 0) return []
  const home = core.everyone().filter((pig) => touched.includes(pig.id) && core.walkHome.walking(pig))
  for (const pig of home) {
    // It walks no farther on the frame of the touch, so its own step does not
    // find the hull again before the hull has moved.
    tossHull(core, one, pig).ranInto.add(pig.id)
  }
  return home
}

/**
 * **A pig walking home runs into a hull**, parked or in the air: `at` is where its
 * step is about to put it, its feet at the height they have. The pump runs before
 * the step's answer is read (0x46B753, 0x46B75C), so the hull is tossed whether the
 * pig then scrapes round it or stands.
 *
 * `[gap]` Whether a walking pig's own step meets a hull already AWAKE hangs on
 * which of the two shapes was built later (0x406F2F..0x406F3D), which is not read
 * (`objects/hull-wake.md` § Open). Here it always does: one point, where the hull's
 * own two sweeps would take two.
 */
export const runIntoHull = (core: BattleCore, pig: Pig, at: { x: number; y: number; z: number }): void => {
  const body = pigBoxOn(at)
  for (const one of core.indoors.all()) {
    if (!leans(one)) continue
    if (one.flight?.ranInto.has(pig.id)) continue
    const pose = one.flight === null ? colliderPose(one) : flightPose(one.flight, one.lean)
    if (!overlap(body, hullBoxOf(pose, HULL_SHAPES[one.kind]))) continue
    tossHull(core, one, pig).ranInto.add(pig.id)
  }
}

/** Every solid the flying hull may run into. `[gap]` One that is itself in the
 * air, another hull or a pig, is passed over: the two-body answer between them is
 * not worked (`objects/hull-wake.md` § The flight, step by step). */
const bodiesInTheWay = (core: BattleCore, one: Building, others: HullOthers, at: HullPose): FlightBody[] => {
  const { indoors, scenery, tumbles } = core
  const mounts = new Map(indoors.all().map((each) => [each.id, each]))
  const aloft = new Set(core.everyone().filter((pig) => tumbles.has(pig)).map((pig) => pig.id))
  const solid = solidsNear(scenery.obstacles, others, one.id, HULL_SHAPES[one.kind], at)
    .filter(({ id }) => (mounts.get(id)?.flight ?? null) === null)
    .map(({ id, box }) => ({ box, building: mounts.get(id)?.mount === 'building' }))
  const pigs = others.pigs.filter(({ id }) => !aloft.has(id)).map((pig) => ({ box: pigBoxAbout(pig), building: false }))
  return [...solid, ...pigs]
}

/** Put the hull, whoever is inside it and its body in the collision world where
 * its flight shows it. */
const show = (core: BattleCore, one: Building, at: Pick<HullPose, 'x' | 'y' | 'z' | 'turn'>): void => {
  const bottom = at.y + HULL_SHAPES[one.kind].up / 2
  const pose = { x: at.x, z: at.z, turn: at.turn, top: bottom - boxHeight(one.box), bottom }
  core.indoors.driveTo(one, pose, core.everyone())
  core.scenery.obstacles.moveTo(one.id, colliderBox(one))
}

/**
 * **Past ±15871 on x or z** (0x49A8C3..0x49A98C): put back where the last frame
 * left it and wrecked (0x49A9BA, 0x49E1B7), off the ground to the sink (0x49E1C1),
 * and the turn over if the acting pig is in it and the mode is not 13 (0x49E1A2).
 * The test's third axis, a height past ±32766, is not built: a toss rises some 190
 * over ground no shipped height word takes there.
 */
const outOfBounds = (core: BattleCore, one: Building, flight: HullFlight): void => {
  flight.x = flight.from.x
  flight.z = flight.from.z
  const standing = core.hulls.standing().find((each) => each.hull.id === one.id)
  if (standing === undefined) throw new Error(`a hull ${one.id} out of bounds has no health`)
  standing.hull.wrecked = true
  one.onGround = false
  if (core.indoors.inside(core.game.currentPig)?.id !== one.id || walkingAway(core.state)) return
  core.state.spent = true
  core.state.clockHold = ClockHold.Up
}

/** What a hull in the air touches hears of it as of any vehicle's touch, the crate it
 * comes down on and the loose piece alike (0x49E913). */
const meetThings = (core: BattleCore, one: Building, met: readonly Building['id'][], velocity: Vec): void => {
  scuffPieces(core, one.id, met, { velocity })
  meetCrates(core, one, met)
}

/** One exe frame of one hull in the air: the world step, then its own update. */
const flyFrame = (core: BattleCore, one: Building, flight: HullFlight): void => {
  const { query, scenery } = core
  const shape = HULL_SHAPES[one.kind]
  const height = setDownGround(cellsOf(query))
  flight.ranInto.clear()
  flight.from = { x: flight.x, y: flight.y, z: flight.z, turn: flight.turn }
  const others = hullOthers(core)
  const gather = (): ReturnType<typeof hullContacts> =>
    hullContacts(scenery.obstacles, others, one.id, shape, flightPose(flight, one.lean))
  const ground = {
    height,
    normal: (x: number, z: number) => query.normal(x, z),
    tileType: (x: number, z: number) => query.tileType(x, z)
  }
  const near = bodiesInTheWay(core, one, others, flightPose(flight, one.lean))
  // How fast it meets what is in its way, before that answers (0x407851).
  const { velocity: came } = stepFree(flight, flight.velocity)
  const rests = stepHullFlight(flight, one.lean, shape, near, ground)
  // The world update's pump comes after the rest rule (0x4A8950, 0x4A8955), so a
  // hull just laid to rest is woken again by a pig that reached it.
  const reached = gather()
  meetThings(core, one, reached.solids, came)
  const tossed = tossFrom(core, one, reached.pigs)
  if (rests && tossed.length === 0) {
    // Asleep where the flight left it, sitting on its box: nothing sets it down
    // until it is driven, or goes on with a settle the toss cut short.
    show(core, one, flight)
    one.flight = null
    return
  }
  // The airborne arm: the turn, the gather and its pump, then the tilt (0x49E850).
  turnHullFlight(flight, core.random)
  const { touched, pigs, solids } = gather()
  one.onGround = !touched && flightOnGround(flightPose(flight, one.lean), shape, height)
  meetThings(core, one, solids, flight.velocity)
  tossFrom(core, one, pigs)
  leanStep(one.lean, flight, shape, (x, z) => query.height(x, z), 1)
  if (Math.abs(flight.x) > THROWN_LIMIT || Math.abs(flight.z) > THROWN_LIMIT) outOfBounds(core, one, flight)
}

/** Every hull in the air, by as many whole exe frames as `delta` completes, and
 * drawn between the last two. */
export const flyHulls = (core: BattleCore, delta: number): void => {
  for (const one of core.indoors.all()) {
    if (one.flight === null) continue
    one.flight.carry += delta
    while (one.flight !== null && one.flight.carry >= FRAME_SECONDS) {
      one.flight.carry -= FRAME_SECONDS
      flyFrame(core, one, one.flight)
    }
    if (one.flight !== null) show(core, one, betweenFrames(one.flight, FRAME_SECONDS))
  }
}
