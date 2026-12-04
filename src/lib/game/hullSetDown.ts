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
// The exe writes the height back as a whole number (0x49E767..0x49E788); the
// remake keeps the fraction, which no eye can see.
//
// Pure, game space, Y-down.

import { HULL_SHAPES } from './hullBody'
import type { HullShape } from './hullBody'
import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import type { Ground, HullFootprint } from './hullLean'
import { hullProbes } from './hullProbes'
import type { Building } from './indoors'
import type { Obstacle, ObstaclePose } from './obstacles'

/** The exe body's centre, Y-down, when the hull is set down here (`0x49E720`):
 * `up/2` above the highest ground under its five probes, the probes turned by
 * the hull's yaw and lean. */
export function setDownBody(
  at: HullFootprint,
  lean: HullTilt,
  shape: HullShape,
  ground: Ground
): number {
  const rotate = leanBasis(at.turn, lean)
  let body = Infinity
  for (const local of hullProbes(shape)) {
    const p = rotate(local)
    // The probe touches when the body stands at the ground under it less the
    // probe's own drop; the one that asks for the HIGHEST body (the smallest
    // Y-down) is the one the exe's least clearance picks.
    body = Math.min(body, ground(at.x + p.x, at.z + p.z) - p.y)
  }
  return body
}

/** The box's top and bottom when the hull is set down here: its bottom at the
 * probes' depth under the body, its own height kept. */
export function setDownBox(
  at: HullFootprint,
  lean: HullTilt,
  shape: HullShape,
  height: number,
  ground: Ground
): Pick<Obstacle, 'top' | 'bottom'> {
  const bottom = setDownBody(at, lean, shape, ground) + shape.up / 2
  return { top: bottom - height, bottom }
}

/** The height of this box, top to bottom. */
export const boxHeight = (box: Pick<Obstacle, 'top' | 'bottom'>): number => box.bottom - box.top

/** **Set down where it stands**: the hull's own x, z and turn, its height off
 * the ground under it — the build's set-down (0x49E241) and the settle's
 * (0x49D5FA). */
export function setDownInPlace(one: Pick<Building, 'box' | 'kind' | 'lean'>, ground: Ground): ObstaclePose {
  const { top, bottom } = setDownBox(one.box, one.lean, HULL_SHAPES[one.kind], boxHeight(one.box), ground)
  return { x: one.box.x, z: one.box.z, turn: one.box.turn, top, bottom }
}
