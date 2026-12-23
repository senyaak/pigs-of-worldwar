// EVERY HULL SETTLES onto the ground it stopped on, every frame, in every mode
// (lib/game/hullLean.ts). The exe runs it in each vehicle's own per-frame
// (0x49D5FA, inside 0x49D4C0), which is nobody's turn in particular: set down,
// then leaned (lib/game/hullSetDown.ts), then tested for a solid contact, which
// takes the frame back (lib/game/hullBody.ts) and is the hull's ground contact
// (`Building.onGround`).

import { hullContacts } from '../hullBody'
import { colliderBox, colliderPose } from '../hullCollider'
import { boxOnGround } from '../hullGround'
import { HULL_SHAPES } from '../vehicles'
import { leanSettle, leans, settlesNow } from '../hullLean'
import { setDownGround, setDownInPlace } from '../hullSetDown'
import type { Building } from '../indoors'
import { cellsOf } from '../mapCells'
import type { ObstaclePose } from '../obstacles'
import { hullOthers } from './bodies'
import type { BattleCore } from './core'
import { meetCrates } from './hullCrates'
import { scuffPieces } from './pieceBump'
import { tossFrom } from './toss'

/** One frame of the settle, for every hull on the map. */
export const leanHulls = (core: BattleCore, delta: number): void => {
  const { indoors, query, scenery, everyone } = core
  const ground = (x: number, z: number): number => query.height(x, z)
  // The set-down's probes stand on the exe's own whole ground (0x49E529,
  // 0x49E52E); the lean's corners still ask the plane (lib/game/hullLean.ts).
  const probed = setDownGround(cellsOf(query))
  // The hull's box, and whoever is inside it with it (lib/game/indoors.ts,
  // `driveTo`).
  const standAt = (one: Building, pose: ObstaclePose): void => {
    indoors.driveTo(one, pose, everyone())
  }
  for (const one of indoors.all()) {
    // A hull in the air neither sets down nor settles (0x49A86D).
    if (!leans(one) || one.flight !== null) continue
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
    standAt(one, setDownInPlace(one, probed))
    leanSettle(one.lean, one.box, shape, ground, delta)
    // …then gathers again (0x49D679), and a SOLID contact (`[+0x19C]`,
    // 0x49D67E) puts back x and z, the height and the rotation
    // (0x49D68C..0x49D711): the whole frame, as the drive's undo does. The
    // x and z it puts back (`[+0x2C]`, `[+0x2E]`) are the hull's own, which
    // the settle never moves. Whether the settle goes on is the lean's
    // answer alone, cleared before the test (0x49D661) and not put back.
    // The box is tested as it now leans (0x49D679 comes after the lean), about
    // the body the set-down left it at (lib/game/hullCollider.ts).
    // Anything solid: a pig, a crate and another hull too (lib/game/hullBody.ts)
    // — and a pig touched here is not run over, the hull not being driven
    // (`[veh+0xC0]` is clear on a settle frame, 0x49D5DA; 0x478092).
    const { touched: blocked, pigs, solids } = hullContacts(
      scenery.obstacles,
      hullOthers(core),
      one.id,
      shape,
      colliderPose(one)
    )
    if (blocked) {
      standAt(one, before)
      one.lean.pitch = pitch
      one.lean.roll = roll
    }
    // That gather is also the hull's ground contact, the water sink's gate
    // (lib/game/hullWater.ts): 0 when it met another body (0x49E28D,
    // 0x49E335 → 0x49E351), else 1 if the heightfield counted a corner of the
    // box as the set-down and the lean left it (0x49E337;
    // lib/game/hullGround.ts). The last settle frame's stays while the hull is
    // parked (`objects/hull-wake.md` § `[veh+0x105]` when it goes back to
    // sleep).
    one.onGround = !blocked && boxOnGround(colliderPose(one), shape, probed)
    // Its body in the collision world, where the frame left it and leaned as it
    // now is: what a pig walks into and a round stops in (lib/game/obstacles.ts).
    // The test above passes its own record over, so it is moved once, here.
    scenery.obstacles.moveTo(one.id, colliderBox(one))
    // A pig on its way home met by the settle's gather wakes it like any other
    // touch: the gather pumps its contacts at once (0x49D679, 0x49E913).
    tossFrom(core, one, pigs)
    // …and so are a loose piece and a crate handed theirs. A piece at rest and a dead
    // pig's boots are not: that arm asks for the drive (`[veh+0xC0]`, 0x48EB6E).
    scuffPieces(core, one.id, solids, { inUpdate: true })
    meetCrates(core, one, solids)
  }
}
