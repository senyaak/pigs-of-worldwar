// EVERY HULL SETTLES onto the ground it stopped on, every frame, in every mode
// (lib/game/hullLean.ts). The exe runs it in each vehicle's own per-frame
// (0x49D5FA, inside 0x49D4C0), which is nobody's turn in particular: set down,
// then leaned (lib/game/hullSetDown.ts), then tested for a solid contact, which
// takes the frame back (lib/game/hullBody.ts).

import { hullBlocked } from '../hullBody'
import { HULL_SHAPES } from '../vehicles'
import { leanSettle, leans, settlesNow } from '../hullLean'
import { setDownInPlace } from '../hullSetDown'
import type { Building } from '../indoors'
import type { ObstaclePose } from '../obstacles'
import { hullOthers } from './bodies'
import type { BattleCore } from './core'

/** One frame of the settle, for every hull on the map. */
export const leanHulls = (core: BattleCore, delta: number): void => {
  const { indoors, query, scenery, everyone } = core
  const ground = (x: number, z: number): number => query.height(x, z)
  // The hull's box, and whoever is inside it with it (lib/game/indoors.ts,
  // `driveTo`).
  const standAt = (one: Building, pose: ObstaclePose): void => {
    indoors.driveTo(one, pose, everyone())
  }
  for (const one of indoors.all()) {
    if (!leans(one)) continue
    const shape = HULL_SHAPES[one.kind]
    if (!settlesNow(one.lean)) {
      leanSettle(one.lean, one.box, shape, ground, delta)
      continue
    }
    // `[exe]` objects/vehicle-collision.md § Where it runs: a settle frame
    // keeps the rotation (0x49D608) and the height (0x49D62E) it starts with,
    // sets the hull down (0x49D649) and leans it (0x49D655)…
    const before: ObstaclePose = { ...one.box }
    const { pitch, roll } = one.lean
    standAt(one, setDownInPlace(one, ground))
    leanSettle(one.lean, one.box, shape, ground, delta)
    // …then gathers again (0x49D679), and a SOLID contact (`[+0x19C]`,
    // 0x49D67E) puts back x and z, the height and the rotation
    // (0x49D68C..0x49D711): the whole frame, as the drive's undo does. The
    // x and z it puts back (`[+0x2C]`, `[+0x2E]`) are the hull's own, which
    // the settle never moves. Whether the settle goes on is the lean's
    // answer alone, cleared before the test (0x49D661) and not put back.
    // The box is tested as it now leans (0x49D679 comes after the lean).
    const { x, z, turn, top, bottom } = one.box
    const leaned = { pitch: one.lean.pitch, roll: one.lean.roll }
    // Anything solid: a pig, a crate and another hull too (lib/game/hullBody.ts)
    // — and a pig touched here is not run over, the hull not being driven
    // (`[veh+0xC0]` is clear on a settle frame, 0x49D5DA; 0x478092).
    const pose = { x, y: (top + bottom) / 2, z, turn, ...leaned }
    if (hullBlocked(scenery.obstacles, hullOthers(core), one.id, shape, pose)) {
      standAt(one, before)
      one.lean.pitch = pitch
      one.lean.roll = roll
    }
    // Its body in the collision world, where the frame left it and leaned as it
    // now is: what a pig walks into and a round stops in (lib/game/obstacles.ts).
    // The test above passes its own record over, so it is moved once, here.
    scenery.obstacles.moveTo(one.id, { ...one.box, tilt: one.lean })
  }
}
