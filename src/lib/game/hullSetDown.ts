// THE HULL IS SET DOWN on the ground under it — it never falls.
//
// `[exe]` objects/vehicle-collision.md § Setting the hull down: `0x49E720`
// takes the five probes' clearances over the ground, the least of them `m`,
// and moves the body by `m` (0x49E734..0x49E788). The probe with the least
// clearance ends touching, so the body's centre ends `up/2` above the HIGHEST
// ground under the five, however far above or below it was. Nothing limits
// the move.
//
// § Does a hull fall?: **not while it drives**. The drive moves x and z
// (0x49BC3D..0x49BC8C) and the set-down puts it on its probes in the same
// frame: no velocity, no fall damage, nothing refused — the vehicle class has
// no caller of `Map::IsBlocked`. Driven off a cliff, it is at the bottom on the
// next frame.
//
// When it runs (§ Where it runs): as the hull is built, after its four leans
// (0x49E241); on every frame it is driven and nothing solid undid (0x49E7FC,
// before that frame's lean at 0x49E808); and on every frame of the settle after
// a stop (0x49D649, before that frame's lean at 0x49D655; a solid contact
// after both takes the frame back, lib/game/battle/lean.ts).
//
// **Where the BOX stands against that body is the remake's, and measured.**
// Every ground vehicle the 61 shipped POGs place on flat ground (12 of the 21)
// has its record's box (lib/game/obstacles.ts, `boxOf`) bottom on the ground —
// exactly the probes' depth, `up/2` under the set-down body
// (e2e/002/hull-lean.spec.ts measures it). So the box's BOTTOM is stood at the
// probes' depth under the body, which leaves every flat placement where the
// map put it. The art is NOT drawn at the box: it is drawn at the body
// (`objects/vehicle-art.md`, lib/game/mountCentre.ts), `up/2` over the box's
// bottom.
//
// **The ground under each probe is the exe's whole number** (`setDownGround`),
// and **the height is written back as a WHOLE number of the exe's units**,
// half a unit of ours (`wholeSetDown`).
//
// Pure, game space, Y-down.

import { HULL_SHAPES } from './vehicles'
import type { HullShape } from './vehicles'
import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import type { Ground, HullFootprint } from './hullLean'
import { hullProbes } from './hullProbes'
import type { Building } from './indoors'
import type { Obstacle, ObstaclePose } from './obstacles'
import { fromExeY, toExeY } from './terrain'
import { sampleHeight } from './mapCells'
import type { MapCells } from './mapCells'

/** A 32-bit integer's low 16 bits, read signed: the exe's `movsx` of a word. */
const signedWord = (v: number): number => (v << 16) >> 16

/**
 * **The ground under a set-down's probe**, a whole number of the exe's units:
 * `Map::SampleHeight` at the whole x and z the probe asks at, with the
 * sampler's own integer sums (lib/game/mapCells.ts `sampleHeight`), its
 * answer taken as a 16-bit signed integer, and brought back to our units,
 * Y-down, through `fromExeY`.
 *
 * `[exe]` objects/vehicle-collision.md § The contact gather: the probe loop
 * calls `Map::SampleHeight` (0x49E529) at the cut x and z and sign-extends its
 * word (0x49E52E) before the clearance is taken.
 *
 * So it is NOT the remake's plane cut whole: the sampler shifts each of its
 * two products down 9 before it doubles their sum (terrain/height.md,
 * 0x4A51E9 and 0x4A51EC on one triangle, 0x4A5227 and 0x4A523E on the
 * other), two floors of under one stored unit each, so its answer is never
 * above the plane and under it by less than 4 of the exe's units, 2 of ours.
 * At a tile's vertex, and on any tile whose corners are level, the two agree.
 */
export const setDownGround =
  (cells: MapCells): Ground =>
  (x, z) =>
    fromExeY(0 - signedWord(sampleHeight(cells, x, z)))

/**
 * Where the probes ask the body's centre to be, Y-down, before the exe's
 * whole-number write-back: `up/2` above the highest ground under its five
 * probes, the probes turned by the hull's yaw and lean.
 *
 * **Each probe asks the ground at a WHOLE x and z.** `[exe]`
 * objects/vehicle-collision.md § The contact gather: the body's x and z are
 * cut toward zero (0x49E3C5, 0x49E410, by 0x4AE390, which truncates), and the
 * probe's x and z on them are cut again (0x49E50F, 0x49E51D).
 *
 * The ground it is asked is the caller's: the engine hands it the exe's own,
 * `setDownGround`, whole in the exe's units. The lean's four corner probes
 * still ask the remake's plane (lib/game/hullLean.ts).
 */
export function probesBody(at: HullFootprint, lean: HullTilt, shape: HullShape, ground: Ground): number {
  const rotate = leanBasis(at.turn, lean)
  const x = Math.trunc(at.x)
  const z = Math.trunc(at.z)
  let body = Infinity
  for (const local of hullProbes(shape)) {
    const p = rotate(local)
    // The probe touches when the body stands at the ground under it less the
    // probe's own drop; the one that asks for the HIGHEST body (the smallest
    // Y-down) is the one the exe's least clearance picks.
    body = Math.min(body, ground(Math.trunc(x + p.x), Math.trunc(z + p.z)) - p.y)
  }
  return body
}

/**
 * **The height the set-down writes back**, a whole number OF THE EXE'S
 * vertical units — half a unit of ours: where the probes ask for (`asked`),
 * cut TOWARD the whole part of the height the body had (`was`).
 *
 * `[exe]` objects/vehicle-collision.md § The contact gather and § Setting the
 * hull down: the gather takes the body's height cut toward zero
 * (0x49E3EB, 0x4AE390 sets the FPU to truncate), and each probe's clearance
 * over the ground is cut toward zero again (0x49E53D); the set-down takes the
 * least of them off the body's height cut toward zero (0x49E762, 0x49E767)
 * and writes that whole number back (0x49E769..0x49E783). A cut toward zero
 * keeps order, so the least cut clearance is the least clearance cut: the
 * height is `w − trunc(w − asked)`, `w` the old height's whole part. So the
 * fraction is cut off on the side the hull came from: moved down onto lower
 * ground it stops short of it by less than one of the exe's units, and moved
 * up the same.
 *
 * Those heights are the exe's own, twice ours (`HEIGHT_SCALE`, lib/game/
 * terrain.ts): the body here is game space, and so is the ground under its
 * probes (`setDownGround` brings the exe's back), so the cut is taken in the
 * exe's units (`toExeY` in, `fromExeY`
 * out). The exe's Y is up and ours down; a cut toward zero is odd, so the
 * sign does not change the height.
 */
export function wholeSetDown(was: number, asked: number): number {
  const whole = Math.trunc(toExeY(was))
  return fromExeY(whole - Math.trunc(whole - toExeY(asked)))
}

/** The exe body's centre, Y-down, when the hull is set down here (`0x49E720`),
 * from `was`, the body's centre before it: `up/2` above the highest ground
 * under its five probes (`probesBody`), written back whole (`wholeSetDown`). */
export function setDownBody(
  at: HullFootprint,
  lean: HullTilt,
  shape: HullShape,
  ground: Ground,
  was: number
): number {
  return wholeSetDown(was, probesBody(at, lean, shape, ground))
}

/** The body's centre, Y-down, of a hull whose box stands here: the probes'
 * depth, `up/2`, over the box's bottom. */
export const bodyOf = (box: Pick<Obstacle, 'bottom'>, shape: HullShape): number => box.bottom - shape.up / 2

/** The box's top and bottom when the hull is set down here: its bottom at the
 * probes' depth under the body, its own height kept. `was` is the body's
 * centre before (`bodyOf` the box as it stood). */
export function setDownBox(
  at: HullFootprint,
  lean: HullTilt,
  shape: HullShape,
  height: number,
  ground: Ground,
  was: number
): Pick<Obstacle, 'top' | 'bottom'> {
  const bottom = setDownBody(at, lean, shape, ground, was) + shape.up / 2
  return { top: bottom - height, bottom }
}

/** The height of this box, top to bottom. */
export const boxHeight = (box: Pick<Obstacle, 'top' | 'bottom'>): number => box.bottom - box.top

/** **Set down where it stands**: the hull's own x, z and turn, its height off
 * the ground under it — the build's set-down (0x49E241) and the settle's
 * (0x49D5FA). */
export function setDownInPlace(one: Pick<Building, 'box' | 'kind' | 'lean'>, ground: Ground): ObstaclePose {
  const shape = HULL_SHAPES[one.kind]
  const { top, bottom } = setDownBox(one.box, one.lean, shape, boxHeight(one.box), ground, bodyOf(one.box, shape))
  return { x: one.box.x, z: one.box.z, turn: one.box.turn, top, bottom }
}
