// A PIG'S BOX — the one collider a pig has, whatever meets it.
//
// `[exe]` `movement/collision-box.md` § A pig's box: the body is born a cube of
// 170 (0x4A8F02) and resized before the pig is placed, through
// `MakeCollider(0, 160, 320, 160)` (0x466F19): half-extents 80 along x, 160
// along y, 80 along z (0x40568F, 0x40568C, 0x4056A9). No pose, crouch, swim or
// death gives it another size. § Where the box stands: its centre is 160 over
// the ground under the pig (`Pig::GetGroundY`, 0x479860), so it stands from the
// feet to 320 over them. § A pig's box is not turned: its faces lie along the
// world's axes whichever way the pig looks (the identity 3×3, 0x4065FA).
//
// The sizes are the exe's and so are the heights as they stand: an exe vertical
// number is in the PMG's own unit, the ground's (`terrain/height.md` § In the
// remake), and the pig is drawn 326 tall in it (docs/facts/space-and-scale.md).
//
// Pure, game space, Y-down.

import type { Oriented, Vec } from './orientedBox'

/** Half of the pig's 160 × 320 × 160, along the world's x, y and z. */
export const PIG_HALF = [80, 160, 80] as const

/** The box's corner radius, `[shape+0xC]`: √(80² + 160² + 80²) = 195.96
 * (0x4056E2). */
export const PIG_CORNER_RADIUS = Math.hypot(...PIG_HALF)

/** The world's axes: a box along them is not turned at all. */
const WORLD_AXES: Oriented['axes'] = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
]

/** The middle of the pig's box, its feet at `feet`. */
export const pigMiddle = (feet: Vec): Vec => ({ x: feet.x, y: feet.y - PIG_HALF[1], z: feet.z })

/** The pig's box about its `middle`. */
export const pigBoxAbout = (middle: Vec): Oriented => ({ centre: middle, axes: WORLD_AXES, half: PIG_HALF })

/** The pig's box, its feet at `feet`. */
export const pigBoxOn = (feet: Vec): Oriented => pigBoxAbout(pigMiddle(feet))
