// WHETHER THE HULL'S BOX MEETS THE GROUND — the ground half of its contact
// flag `[veh+0x105]`, the water sink's gate (lib/game/hullWater.ts).
//
// `[exe]` objects/vehicle-collision.md § The contact gather: the gather 0x49E270
// sweeps the hull's COLLIDER (`[body+0x4C]`, 0x49E890 → 0x406AD0), writes the
// flag 0 (0x49E28D) and then 1 on the landscape's record (0x49E337), which the
// sweep puts last; it stops at the first record that is not the ground
// (0x49E335 → 0x49E351). So the flag is 1 when the box touched no other body
// (lib/game/hullBody.ts) AND the landscape's record is there at all — when the
// heightfield's box test counted a corner.
//
// `[exe]` movement/pig-ground-step.md § 0x40E6D0, whole (the heightfield's box
// slot, reached from the hull's sweep at 0x4076E6): the box's eight corners,
// `M·(±a, ±b, ±c)` about the body turned by its 3×3 (0x405810), each asked
// `Map::SampleHeight` at its whole x and z (0x40E7FD), and COUNTED when that
// ground is at or above the corner's whole height (0x40E80C, `cmp bx, ax;
// jl`). None counted, no record (0x40E86C). The lift arm (0x40E875) needs
// `[0x4DE9D8]`, up only inside the physics step, and the gather runs in the
// vehicle's own update: it never lifts here.
//
// The box is the collider's (lib/game/hullCollider.ts): the kind's three
// half-extents about the body, at its yaw and lean — the same box the sweep
// meets the other bodies with. A set-down hull's body stands `up/2` over its
// highest probe's ground and the box reaches `up` under the body, so its
// bottom face lies `up/2` under the probes: on any plane, and on the flat
// whatever its lean, a bottom corner is in the ground and the flag's ground
// half is 1. Only ground that falls away under all four bottom corners —
// a hull on a peak or a crest — leaves it 0.
//
// The corner walk also ends at the first corner outside ±16384 (0x40E7AA,
// § The corner walk's end). A ground hull's centre is never past 11584: no
// shipped POG places one farther out (`objects/vehicle-yaws.py` prints every
// placed vehicle's x and z), the generator sites one at columns and rows
// 16..47, inside ±8192 (`objects/hull-water-reach.md` § Where the generator
// puts a TANK, 0x4529E2..0x452A1A), and the drive moves it only inside
// ±0x3000 (lib/game/drive.ts, `WORLD_LIMIT`). The farthest a ground kind's
// corner reaches from its centre, a CARRY's `sqrt(384² + 192² + 256²)`, about
// 500, keeps every corner inside ±16384: that arm is never taken, and is not
// built.
//
// Pure, game space, Y-down.

import type { HullPose } from './hullBody'
import { leanBasis } from './hullFrame'
import type { Ground } from './hullLean'
import { toExeY } from './terrain'
import type { HullShape } from './vehicles'

/** The eight corners' signs along the box's own x, y and z. */
const SIGNS = [-1, 1] as const

/**
 * **Whether the heightfield's box test counts a corner of this hull's box**
 * (0x40E6D0, 0x40E80C): a corner whose whole height, in the exe's units, is
 * at or under the ground there.
 *
 * `ground` is the exe's own whole ground in game units, as the set-down asks
 * it (lib/game/hullSetDown.ts, `setDownGround`): `Map::SampleHeight` at the
 * corner's whole x and z, its word sign-extended. It comes back to the exe's
 * word exactly through `toExeY`, and the corner's height is cut toward zero
 * in those units (0x4AE390), Y-up there and Y-down here.
 */
export function boxOnGround(pose: HullPose, shape: HullShape, ground: Ground): boolean {
  const rotate = leanBasis(pose.turn, pose)
  for (const sx of SIGNS) {
    for (const sy of SIGNS) {
      for (const sz of SIGNS) {
        const p = rotate({ x: sx * shape.along, y: sy * shape.up, z: sz * shape.across })
        const x = Math.trunc(pose.x + p.x)
        const z = Math.trunc(pose.z + p.z)
        const height = Math.trunc(-toExeY(pose.y + p.y))
        if (-toExeY(ground(x, z)) >= height) return true
      }
    }
  }
  return false
}
