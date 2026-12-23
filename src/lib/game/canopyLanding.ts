// Where a PIG under a canopy comes down, and what becomes of it there: the
// ground, an object's top, another pig — or no landing at all, the canopy lost
// on something's side or on something moving.
//
// `parachute.ts` is one descent onto a floor it is handed; this is a pig's, in
// the level's drop-in (lib/game/dropIn.ts) and off a jetpack
// (lib/game/jetpack.ts) alike. A crate's descent (lib/game/airDrop.ts) is not a
// pig's and does not come here. Which touch is which is
// lib/game/canopyContact.ts's.
//
// `[exe]` `parachute/object-landing.md`, `Pig::OnHit`'s canopy arm:
//
// - **Landed, 0x4717D0**, on an object as on dry ground, but the pig is not put
//   at the ground's height: `Pig::OnHit` clears `[pig+0x390]` at its head
//   (0x47739D), so the landing sends it to the lift 0x4798B0 (0x471840,
//   0x4718B1; lib/game/liftClear.ts). The water's landing 0x471BE0 is the
//   landscape callback's pick alone (0x477186, `parachute/notes.md`
//   § Landing): whatever stands under the object, this one is dry.
// - **Landed on a pig, 0x47762F..0x4776AF**: the same, and at once thrown off,
//   64 a frame at 45° up any way at all; the pig under takes one point.
// - **Not landed, 0x471A10 and 0x470C70**: the canopy gone, with a landing's
//   dust, thud and footstep, and the pig falls on as a thrown one. Neither
//   routine writes a velocity (`weapons/jetpack-airborne-pig.md` § 3), so it
//   goes on at the speed it was coming down.
//
// The contact stops the feet on the top they met, and the lift then raises them
// clear of anything else the body is in.
//
// The ground is met with the corners of the pig's box, as by any pig in the air
// (lib/game/pigGround.ts), and answered before anything else met with it: the landscape's
// contact is the last found and the first delivered (0x4076C5, 0x409D24..0x409D37). The
// pig is put on the ground under its centre (0x47188F).

import { CanopyBodyKind, CanopyTouch, topOf, touchOf, touches } from './canopyContact'
import type { CanopyBody } from './canopyContact'
import { originY } from './body'
import type { Emit } from './events'
import type { Pig } from './game'
import { hurtPig, isDead } from './health'
import { liftClear } from './liftClear'
import { ANIM, restingY } from './locomotion'
import { fallDrop, landDrop } from './parachute'
import type { DropState } from './parachute'
import type { Pickup } from './pickups'
import { pigOnGround } from './pigGround'
import type { Point } from './pose'
import { DAMAGE_UNIT } from './projectile'
import type { Random } from './random'
import type { TerrainQuery } from './terrain'
import { OFF_A_PIG_SPEED, flingVelocity } from './tumble'
import type { Velocity } from './tumble'

/** What a pig landed on takes, in 128ths: `TakeDamage(0x80, 0)`, one point
 * (0x4776AC). */
export const LANDED_ON_DAMAGE = 0x80

/** What ends a pig's time under a canopy. */
export enum Touchdown {
  /** The landscape: on dry ground 0x4717D0, in water 0x471BE0. */
  Ground = 'ground',
  /** An object's top: 0x4717D0 and its lift, wherever the object stands. */
  Object = 'object',
  /** Another pig's: the same, and thrown off it. */
  Pig = 'pig',
  /** A side, or something moving: no landing, and no canopy. */
  Lost = 'lost'
}

/** How one descent ended. */
export type CanopyEnd =
  | { touchdown: Touchdown.Ground | Touchdown.Object }
  | { touchdown: Touchdown.Pig; under: Pig }
  | {
      touchdown: Touchdown.Lost
      /** How fast it was coming down, units a second. */
      vy: number
    }

/** The world a canopy comes down in. */
export interface CanopyWorld {
  query: TerrainQuery
  /** Every body near (x, z) but the pig's own (lib/game/canopyBodies.ts). */
  bodies(pig: Pig, x: number, z: number): readonly CanopyBody[]
  /** A pickup met in passing: its own contact slot runs, and gives itself to
   * the pig or does not (0x4A8B5D). */
  passed(pig: Pig, id: Pickup['id']): void
  /** Put the pig into FLYING, 0x470C70, from where it is, at this velocity. */
  throwOff(pig: Pig, velocity: Velocity): void
  /** The battle's one random stream, in [0, 1) (lib/game/random.ts). */
  random: Random
  training: boolean
}

/**
 * One frame of a pig's descent, the pig already steered to its (x, z) of now.
 * Null while it is still under way, and after; on the frame that ends it, how. The pig's position follows.
 *
 * `[gap]` Two bodies touched in one frame reach the exe's handler one after the
 * other, and the first one to end the canopy decides (0x4A8B00): that order is
 * not read, the ground's before both apart. Here a top is taken before a side.
 */
export function descendPig(
  drop: DropState,
  world: CanopyWorld,
  pig: Pig,
  delta: number
): CanopyEnd | null {
  if (drop.landed) return null
  const { x, z } = pig.position
  const ground = restingY(world.query, x, z)
  fallDrop(drop, delta)
  const { vy } = drop
  const at: Point = { x, y: Math.min(drop.y, ground), z }
  const bodies = world.bodies(pig, x, z)
  const met = bodies.map((body) => ({ body, touch: touchOf(body, at) }))

  /** The canopy has ended with the feet at `y`. */
  const over = (y: number, end: CanopyEnd): CanopyEnd => {
    landDrop(drop, y)
    pig.position = { x, y: drop.y, z }
    return end
  }

  for (const { body, touch } of met) {
    if (touch === CanopyTouch.Passed && body.kind === CanopyBodyKind.Pickup) world.passed(pig, body.id)
  }
  if (pigOnGround(world.query, { x, y: drop.y, z }, (atX, atZ) => restingY(world.query, atX, atZ)) !== null) {
    return over(ground, { touchdown: Touchdown.Ground })
  }
  const tops = met.filter(({ touch }) => touch === CanopyTouch.Landed).map(({ body }) => body)
  // Y counts down: the highest top is the smallest.
  const on = tops.reduce<CanopyBody | null>(
    (best, one) => (best === null || topOf(one, at) < topOf(best, at) ? one : best),
    null
  )
  if (on !== null) {
    const y = liftClear((footY) => bodies.some((body) => touches(body, { x, y: footY, z })), topOf(on, at))
    if (on.kind === CanopyBodyKind.Pig) return over(y, { touchdown: Touchdown.Pig, under: on.pig })
    return over(y, { touchdown: Touchdown.Object })
  }
  if (met.some(({ touch }) => touch === CanopyTouch.Lost)) return over(at.y, { touchdown: Touchdown.Lost, vy })
  pig.position = { x, y: drop.y, z }
  return null
}

/**
 * The canopy lost to something that ran into the pig, between two frames of its
 * own descent: a projectile in flight, whose step met it
 * (lib/game/bodyTouch.ts, `Canopies`). Where the pig is, at the speed it was
 * coming down.
 */
export function loseCanopy(drop: DropState): CanopyEnd {
  const { vy } = drop
  landDrop(drop, drop.y)
  return { touchdown: Touchdown.Lost, vy }
}

/**
 * What the end of a descent does to the pig, and to a pig it came down on —
 * the same for a drop-in and for a jetpack's pilot. `canopy` is whether one was
 * still over it. Answers whether the landing was a WET one.
 */
export function touchDown(pig: Pig, end: CanopyEnd, canopy: boolean, world: CanopyWorld, emit: Emit): boolean {
  const { query } = world
  const { x, z } = pig.position
  const surface = query.tileType(x, z)
  if (canopy) emit({ kind: 'dropCut', pig: pig.id })
  if (end.touchdown === Touchdown.Lost) {
    // 0x471A10's dust, I_PICKUP at 40/150 and footstep at 60 (0x471B35,
    // 0x471B58, 0x471B65) are `Pig::Land`'s own.
    emit({ kind: 'landed', pig: pig.id, at: { ...pig.position }, surface })
    throwPig(pig, { vx: 0, vy: end.vy, vz: 0 }, world, emit)
    return false
  }
  // `SetAnim(0x0a, 0, 1, 1)` at 0x4717f5: clip 10, ONCE. The get-up plays on
  // over the start of the turn, exactly as a committed clip does anywhere else,
  // because the renderer will not let the walking cut it short.
  emit({ kind: 'clip', pig: pig.id, index: ANIM.LAND, once: true })
  // The water's 0x471BE0 where `IsInWater` agrees, else 0x4717D0 (0x477186).
  const wet = end.touchdown === Touchdown.Ground && query.isWater(x, z)
  emit({ kind: 'dropLanded', pig: pig.id, surface, wet })
  if (end.touchdown !== Touchdown.Pig) return wet
  // `0x4A9100(64, 0x200, rand & 0xFFF, 0)`, a whole random turn (0x477695).
  throwPig(pig, flingVelocity(OFF_A_PIG_SPEED, world.random() * 2 * Math.PI), world, emit)
  landedOn(end.under, world.training, emit)
  return false
}

/** FLYING, 0x470C70: clip 38 (0x470CF5) and the flight. */
const throwPig = (pig: Pig, velocity: Velocity, world: CanopyWorld, emit: Emit): void => {
  emit({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
  world.throwOff(pig, velocity)
}

/**
 * The pig come down on, by a canopy (0x4776AC) or by a pig falling, jumping or
 * thrown (0x477874, lib/game/battle/pigMeeting.ts): `Pig::TakeDamage(0x80, 0)`,
 * one point of a blow's cause. So it is the ACTING pig's hit, whoever came down (0x467C17),
 * and it ends the turn only when the pig under is the one whose turn it is
 * (0x467C56) — both `damaged`'s and `hurt`'s listeners'
 * (lib/game/battle/listeners.ts). `by` is that acting pig. Nothing for a dead one (0x467AC9..0x467AE4).
 */
export function landedOn(under: Pig, training: boolean, emit: Emit, by?: Pig['id']): void {
  if (isDead(under)) return
  const amount = LANDED_ON_DAMAGE / DAMAGE_UNIT
  const at = { x: under.position.x, y: originY(under.position.y, under.body), z: under.position.z }
  const outcome = hurtPig(under, amount, training, emit)
  emit({ kind: 'damaged', at, amount, pig: under.id, blow: true })
  // A blow kills nobody but can take one already down past the gib's line.
  if (outcome === 'gibbed') emit({ kind: 'killed', pig: under.id, by, gibbed: true })
}
