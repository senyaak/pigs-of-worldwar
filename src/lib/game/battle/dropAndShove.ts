// THE LAST HOLD OF THE WAIT FOR A STILL WORLD: a pig left on nothing drops, and
// pigs pressed deep into a pig or an object hop out of it.
//
// `[exe]` 0x47D800, read whole (`turns/drop-and-shove.md`). It walks every pig in
// the order they were built, moves each that needs it and answers whether it moved
// any; the first one moved does not end the walk. Who asks it:
//
// - the last test of the waits of modes 13 and 14 (0x49530B, 0x4953D5): a pig moved
//   starts the wait's quiet again, so the battle goes on only once a whole walk has
//   moved nobody (lib/game/battle/turnEnd.ts, settleBeat.ts, wade.ts);
// - the end of every plain landing, `Pig::Land` (0x470B20..0x470B2F), and a way out
//   of a building (0x47CB3E..0x47CB51): a pig moved opens the settle beat
//   (lib/game/battle/settleBeat.ts);
// - a way out of a vehicle onto dry ground (0x47CA95), whose answer nobody reads:
//   the beat opens there anyway.
//
// One pig's turn in the walk:
//
// - passed over in states 1, 3, 4, 6, 7 and 8 (0x47D857..0x47D88D), which are off
//   the field, inside or on the way out of something, dead and dying, and hidden
//   (0x47D893);
// - its box meets nothing where it stands (0x47D96A), nor 32 lower (0x47D9CD): it is
//   thrown as it is (0x47D9E6 → 0x470C70), its velocity left alone, in the flying clip.
//   Neither sweep leaves a body out: any that touches the box holds the pig, one at the
//   top of it alone as well;
// - else its box shrunk by 32 on every side, about the same middle, is swept again
//   (0x47DA8D), and each body in it is answered: ANOTHER PIG is sent off at 32 a
//   frame, 45 degrees up, along the way from this pig to it (0x47DC38); from any
//   OTHER THING this pig is sent off, 32 a frame along the line from the thing's
//   middle to its own (0x47DDBC). Each with a squeal at what was met (0x47DC5F,
//   0x47DDE3). The velocity is set, so the last one written stands. No damage. Here
//   alone the decoy of the pig the walk was asked for is passed over (0x47DC7C).
//
// So two pigs on the ground that press each other both hop: each is the other pig in
// its own turn of the walk. A corpse lying takes no turn, but it is a body like any
// other: it is sent off a pig that stands in it.
//
// `[gap]` The bodies met are the pigs, the map's boxes, the pickups and HIDE's decoys.
// A dead pig's boots are left out until a pig walks on them as on any box (#1192).
// `[gap]` A projectile that touches the box holds the pig in the exe, and is passed over
// in the third sweep alone (0x47DC69). Here none is met. The waits ask with none live
// (0x436DD0), so it can tell only after a landing or a way out (#1777).
// `[gap]` A pig on a jetpack or under a canopy is passed over and met by nobody. In the
// exe another pig's plain landing throws the rider, whose body is out of the physics
// (0x47C877), and a canopy in the air is lost with its pig thrown (0x470C70)
// (#1777).
// What a pig stands on holds it up here too, by the walk's own test (`standOn`,
// lib/game/obstacles.ts), which takes a box whose side only touches: or a pig right on
// that line would be thrown and put back for ever.

import type { GroundUnder } from '../boxGround'
import { originY } from '../body'
import { decoyBox } from '../decoyBox'
import type { Pig } from '../game'
import { isDead } from '../health'
import { EJECT_SPEED, restingY } from '../locomotion'
import { STEP_DOWN } from '../movement'
import { groundWithin } from '../nothingUnder'
import { PICKUP_BOX, STANDING_ON, orientedOf } from '../obstacles'
import type { Obstacle } from '../obstacles'
import { overlap } from '../orientedBox'
import type { Oriented, Vec } from '../orientedBox'
import { PIG_HALF, pigBoxOn, pigMiddle } from '../pigBox'
import { ANGLE_UNITS, bearingOf, headingOfYaw } from '../targeting'
import { PITCH, flingVelocity } from '../tumble'
import type { Velocity } from '../tumble'
import { climbingIn, cratesNow, outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { fling, flightOf, motionOf, tumbleInPlace } from './flight'

/** How deep a body may press into another before it is sent off: the third sweep's box
 * is half 48, 128 and 48 where the pig's is 80, 160 and 80 (0x47D9F0..0x47DA8D). */
const PRESSED = 32

/** The pig's box less that on every side. */
const shrunk = (feet: Vec): Oriented => ({
  ...pigBoxOn(feet),
  half: [PIG_HALF[0] - PRESSED, PIG_HALF[1] - PRESSED, PIG_HALF[2] - PRESSED]
})

/** A solid thing a sweep finds, and the pig it hides when it is a decoy. */
interface Thing {
  box: Obstacle
  hides: Pig['id'] | null
}

/** The solid things about a pig, every one: which of them send it off is the third
 * sweep's own to say. */
const thingsNear = (core: BattleCore, { x, z }: Vec): Thing[] => [
  ...[...core.scenery.obstacles.around(x, z, PIG_HALF[0]), ...cratesNow(core).map(asCube)].map((box) => ({
    box,
    hides: null
  })),
  ...core.hides.decoys().map((decoy) => ({ box: decoyBox(decoy), hides: decoy.pig }))
]

/** A pickup's body: the cube of 128 about its middle, whatever its record says
 * (0x4A8F2A; `PICKUP_BOX`). */
const asCube = (crate: Obstacle): Obstacle => {
  const middle = (crate.top + crate.bottom) / 2
  const half = PICKUP_BOX / 2
  return { ...crate, top: middle - half, bottom: middle + half, halfX: half, halfZ: half }
}

/** The pigs a sweep finds. */
const bodied = (core: BattleCore): Pig[] => {
  const out = outOfPhysics(core)
  const descending = new Set(core.dropIn.live().map(({ pig }) => pig))
  return core.everyone().filter((pig) => !out(pig) && !core.jetpack.holds(pig) && !descending.has(pig))
}

/** Whether the walk passes this pig over. */
const passedOver = (core: BattleCore, pig: Pig): boolean => {
  const { dropIn, ejects, indoors, jetpack, state } = core
  if (isDead(pig) || pig.gone || pig.hidden) return true
  if (indoors.inside(pig) !== null) return true
  // On its way out it is in state 3 or 4 until the clip ends.
  if (state.leaving !== null && state.leaving.pig === pig) return true
  if (ejects.leaving(pig)) return true
  return jetpack.holds(pig) || dropIn.live().some((one) => one.pig === pig)
}

/** Whether this pig's own body is out of the physics, so that its sweeps meet nothing:
 * on a climb in, its own shot still leaving (0x47A24B), or let go by an airship and yet
 * to touch anything. */
const meetsNothing = (core: BattleCore, pig: Pig): boolean => {
  if (climbingIn(core, pig) || core.holds.passes(pig)) return true
  const flight = flightOf(core, pig)
  return flight !== null && flight.airborne !== null && flight.airborne.dropped === true && !flight.airborne.touched
}

/** Whether anything meets the pig's box where it stands (0x47D96A), or 32 lower
 * (0x47D9CD). The ground is asked once, for the lower box: a corner at or under it where
 * the pig stands is under it 32 lower too. */
const held = (core: BattleCore, pig: Pig, others: readonly Pig[], things: readonly Thing[]): boolean => {
  const { x, y, z } = pig.position
  const ground: GroundUnder = (atX, atZ) => restingY(core.query, atX, atZ)
  if (groundWithin(ground, x, z, y)) return true
  const bodies = [...others.map((other) => pigBoxOn(other.position)), ...things.map(({ box }) => orientedOf(box))]
  const swept = [pigBoxOn(pig.position), pigBoxOn({ x, y: y + STEP_DOWN, z })]
  if (swept.some((box) => bodies.some((body) => overlap(box, body)))) return true
  const top = core.scenery.obstacles.standOn(x, z, y, STANDING_ON)
  return top !== null && top <= y + STEP_DOWN
}

/** A bearing any way at all, for two that stand in the same whole spot (0x47DBF9). */
const anyYaw = (core: BattleCore): number => Math.floor(core.random() * ANGLE_UNITS)

/**
 * **Where in the exe's world update the walk is asked from.** The bodies move first
 * (0x4A8945), their contacts are answered next (0x4A8955), and the pigs' own updates come
 * last (0x4A8982), one after another in the order they were built. The update makes a pig
 * that was sent off FLYING (0x46D19F..0x46D1EE), so it depends on the caller whether that
 * comes before the pig's first step (`turns/shove-out.md` § The order, by the caller).
 */
export enum ShovedFrom {
  /** The waits of modes 13 and 14, outside the world update (0x49530B, 0x4953D5): the
   * first step comes first, for every pig. */
  Wait,
  /** The end of `Pig::Land`, among the contacts (0x470B20): every update is still to
   * come, and the first step is a flight's. */
  Landing,
  /** The end of a door clip, in the update of the pig getting out, past its own test
   * (0x46E3E9; 0x47CB3E, 0x47CA95): that pig and those built before it take the first
   * step standing, those built after it fly. */
  WayOut
}

/** The walk's asking: from where, and for which pig. */
interface Asked {
  from: ShovedFrom
  called: Pig['id']
}

/** A pig's place in the order they were built. */
const built = (core: BattleCore, pig: Pig['id']): number => core.game.pigList.indexOf(pig)

/** Whether a pig sent off now takes its first step before the update that makes it
 * FLYING. */
const stepsFirst = (core: BattleCore, { from, called }: Asked, pig: Pig): boolean => {
  if (from === ShovedFrom.WayOut) return built(core, pig.id) <= built(core, called)
  return from === ShovedFrom.Wait
}

/** A pig sent off at `velocity`: `Airborne.shoved` for one that stands and steps first. One
 * out of a door is not FLYING either, though it hangs over the roof here, nor is one this
 * same walk has sent off already. */
const shove = (core: BattleCore, asked: Asked, pig: Pig, velocity: Velocity): void => {
  const outOfDoor = asked.from === ShovedFrom.WayOut && pig.id === asked.called
  const had = flightOf(core, pig)
  const stood = outOfDoor || had === null || (had.airborne !== null && had.airborne.shoved === true)
  fling(core, pig, velocity, true)
  const flight = flightOf(core, pig)
  if (stood && stepsFirst(core, asked, pig) && flight !== null && flight.airborne !== null) flight.airborne.shoved = true
}

/** The other pig sent off this one: 45 degrees up, the way from this to it. */
const sendOff = (core: BattleCore, asked: Asked, pig: Pig, other: Pig): void => {
  const [from, to] = [pig.position, other.position]
  const same = Math.trunc(from.x) === Math.trunc(to.x) && Math.trunc(from.z) === Math.trunc(to.z)
  const yaw = same ? anyYaw(core) : bearingOf(from, to).yaw
  core.emit({ kind: 'pressedOut', at: { x: to.x, y: originY(to.y, other.body), z: to.z } })
  shove(core, asked, other, flingVelocity(EJECT_SPEED, headingOfYaw(yaw), PITCH))
}

/** This pig sent off a thing: along the line from the thing's middle to its own. */
const hopOff = (core: BattleCore, asked: Asked, pig: Pig, thing: Obstacle): void => {
  const from = { x: thing.x, y: (thing.top + thing.bottom) / 2, z: thing.z }
  const to = pigMiddle(pig.position)
  const same = (['x', 'y', 'z'] as const).every((axis) => Math.trunc(from[axis]) === Math.trunc(to[axis]))
  const { yaw, pitch } = bearingOf(from, to)
  const velocity = same
    ? flingVelocity(EJECT_SPEED, headingOfYaw(anyYaw(core)), PITCH)
    : flingVelocity(EJECT_SPEED, headingOfYaw(yaw), (pitch * 2 * Math.PI) / ANGLE_UNITS)
  core.emit({ kind: 'pressedOut', at: from })
  shove(core, asked, pig, velocity)
}

/** Thrown as it is. A climb goes on through it: its skill and its place on the
 * mount's list are left as they were, and the pig goes in once it is down and up
 * again (`objects/climb-thrown.md` § The throw). */
const throwDown = (core: BattleCore, pig: Pig): void => {
  const { ejects, state } = core
  if (state.climbing === pig && !state.climbThrown) {
    state.climbThrown = true
    state.carry = null
    // The IN arm stilled the body (0x46A264).
    tumbleInPlace(core, pig, { vx: 0, vy: 0, vz: 0 })
    return
  }
  if (ejects.climbingIn(pig)) ejects.throwClimb(pig)
  tumbleInPlace(core, pig, motionOf(core, pig))
}

/**
 * **The walk, asked for `called`**: true when it moved a pig.
 */
export const dropAndShove = (core: BattleCore, called: Pig['id'], from: ShovedFrom): boolean => {
  const asked: Asked = { from, called }
  let moved = false
  for (const pig of core.everyone().sort((a, b) => built(core, a.id) - built(core, b.id))) {
    if (passedOver(core, pig)) continue
    if (meetsNothing(core, pig)) {
      throwDown(core, pig)
      moved = true
      continue
    }
    const others = bodied(core).filter((other) => other !== pig)
    const things = thingsNear(core, pig.position)
    const box = shrunk(pig.position)
    const pigsIn = others.filter((other) => overlap(box, pigBoxOn(other.position)))
    // The decoy of the pig the walk was asked for sends nobody off (`[this+0x3B4]`,
    // 0x47DC7C..0x47DC86), and holds one up as any body does.
    const thingsIn = things.filter((thing) => thing.hides !== called && overlap(box, orientedOf(thing.box)))
    for (const other of pigsIn) sendOff(core, asked, pig, other)
    for (const { box: thing } of thingsIn) hopOff(core, asked, pig, thing)
    if (pigsIn.length + thingsIn.length > 0) moved = true
    else if (!held(core, pig, others, things)) {
      throwDown(core, pig)
      moved = true
    }
  }
  return moved
}

/** The waits' own asking, for the first pig of the list (0x49530B, 0x4953D5). */
export const stillToMove = (core: BattleCore): boolean => dropAndShove(core, core.game.pigList[0], ShovedFrom.Wait)
