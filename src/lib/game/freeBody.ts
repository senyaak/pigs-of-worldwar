// ONE STEP OF A BODY THAT NOTHING HOLDS: the drag, the move, then gravity.
//
// `[exe]` the integrator 0x410DE0, which the world step runs on every body of
// its awake list (0x4167E8; `movement/physics.md`, `objects/hull-wake.md` § The
// flight, step by step): the velocity loses a 128th of itself (0x410DF3), the
// body moves by it, and the force it carries goes into the velocity after that,
// so the fall of a frame is moved on the next one.
//
// For the bodies under PLAIN gravity, `[world+0x10]`: a ground hull's
// (lib/game/hullFlight.ts) and a breakable's (lib/game/propBody.ts). A pig and a
// shot in flight have forces of their own.
//
// Pure, game space, Y-down; units a FRAME.

import type { Velocity } from './ballistics'
import type { Vec } from './orientedBox'

/** The plain gravity of `[world+0x10]`, a frame squared: a ground hull's body
 * gets it at birth (0x499AB6, 0x4AA0EC), and so does a breakable's (0x4AA0D0). */
const GRAVITY = 10
/** The linear drag, a share of the velocity a frame (0x410DF3). */
const DRAG = 1 / 128

/** Where the frame leaves the body, and the velocity it goes on with. */
export function stepFree(at: Vec, velocity: Velocity): { at: Vec; velocity: Velocity } {
  const kept = 1 - DRAG
  const v = { x: velocity.x * kept, y: velocity.y * kept, z: velocity.z * kept }
  return {
    at: { x: at.x + v.x, y: at.y + v.y, z: at.z + v.z },
    velocity: { x: v.x, y: v.y + GRAVITY, z: v.z }
  }
}
