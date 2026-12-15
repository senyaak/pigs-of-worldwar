// The wedge count of every pig NOTHING ELSE STEPS: the ones standing about
// while another has the turn.
//
// The exe counts every pig. `Pig::UpdateGroundState` (0x46fd50) runs off every
// pig's own update, every frame, and counts the frames its point is in a wall
// with its feet down (`[pig+0x388]`, 0x46fe8a); the same update reads the count
// (0x46d79e): past 250 the pig is crushed (0x46d7a4), past 25 and on the ground
// it is thrown out (0x46d8a9..0x46d8b9) — `movement/walls.md` in the disasm
// repo, § Wedged in a wall. Not only the acting pig, and not only one in the air.
//
// Here a pig's count lives on whatever steps it (lib/game/wedge.ts): the acting
// pig's walk, a flight, a mad pig's legs, the walk home. A pig none of them
// steps — one standing still, not acting — is counted by this, on the same
// count it had: while another steps it this holds that one's count, and when it
// lets go the count goes on from there, as the exe's one field does. A turn's
// handover is one such change of hands: the next acting pig's walk starts on
// `countOf` (lib/game/battle/handover.ts, `focus`), and the pig whose turn is
// over is counted here from where its walk left it.
//
// The ladder is the pig update's, the crush first. Past 25 the pig is handed to
// the flights (lib/game/tumble.ts) on its count, and their first step throws it
// out of the wall (`Pig::EjectFromWall`, lib/game/locomotion.ts) — the same way a
// passenger a carrier stands on a wall tile goes (lib/game/ejectPig.ts). In the
// air its count runs on there, and so does the crush (lib/game/crush.ts).
//
// Skipped, the count left as it is: a dead pig (state 6 or 7) and one off the
// field (state 1), and one riding (3 and 4) — the update's own skips
// (0x46d755..0x46d77c) — and a passenger still on his way out of a carrier, whose
// glide stands him down (lib/game/ejectPig.ts).
//
// Pure, seconds and game space like the rest of lib/game.

import type { Ejects } from './ejectPig'
import type { Emit } from './events'
import type { Pig } from './game'
import { isDead } from './health'
import { createLocomotion, wedgedAt } from './locomotion'
import type { LocomotionState } from './locomotion'
import type { MadRun } from './madRun'
import type { Obstruction } from './obstacles'
import type { TerrainQuery } from './terrain'
import type { Tumbles } from './tumble'
import type { WalkHome } from './walkHome'
import { countWedge, crushed, ejectDue } from './wedge'
import type { WedgeCount } from './wedge'
import { crushWedged } from './crush'

export interface StandingWedgeWorld {
  pigs: () => Pig[]
  query: TerrainQuery
  /** The map's objects: a pig standing on one is not in the ground under it. */
  obstacles: Obstruction
  /** A pig inside a building or a mount. */
  riding: (pig: Pig) => boolean
  /** The flights: who is in one, and where a pig past 25 is thrown from. */
  tumbles: Pick<Tumbles, 'flight' | 'adopt'>
  walkHome: Pick<WalkHome, 'legs'>
  madRun: Pick<MadRun, 'legs'>
  ejects: Pick<Ejects, 'has'>
}

export interface StandingWedge {
  /** One step of every pig's count. `acting` is stepped on `loco`, the battle's. */
  update(delta: number, where: { acting: Pig; loco: LocomotionState }): void
  /** The count this pig is on now, whoever steps it: what the next to step it
   * goes on from. */
  countOf(pig: Pig): WedgeCount
}

/** A pig's count, and whether it is this module's own or the state of whatever
 * steps the pig. */
interface Held {
  count: WedgeCount
  own: boolean
}

export function createStandingWedge(world: StandingWedgeWorld, emit: Emit): StandingWedge {
  const { query } = world
  const held = new Map<Pig['id'], Held>()

  /** The state another stepper counts this pig on, or null when none does. */
  const steppedOn = (pig: Pig, acting: Pig, loco: LocomotionState): LocomotionState | null => {
    if (pig === acting) return loco
    return world.tumbles.flight(pig) ?? world.madRun.legs(pig) ?? world.walkHome.legs(pig)
  }

  const countOf = (pig: Pig): WedgeCount => {
    const { wedgedFrames, wedgeCarry } = held.get(pig.id)?.count ?? { wedgedFrames: 0, wedgeCarry: 0 }
    return { wedgedFrames, wedgeCarry }
  }

  return {
    countOf,
    update(delta, { acting, loco }) {
      for (const pig of world.pigs()) {
        if (isDead(pig) || pig.gone || world.riding(pig) || world.ejects.has(pig)) continue
        const other = steppedOn(pig, acting, loco)
        if (other !== null) {
          held.set(pig.id, { count: other, own: false })
          continue
        }
        // Let go of: the count goes on from where its stepper left it.
        const had = held.get(pig.id)
        const count: WedgeCount = had?.own === true ? had.count : countOf(pig)
        held.set(pig.id, { count, own: true })
        const { x, y, z } = pig.position
        countWedge(count, wedgedAt(query, world.obstacles, x, y, z), delta)
        // The pig update's ladder, the 250 first (0x46d7a4), then the 25
        // (0x46d8a9) — on its feet, so never skipped for state 5.
        if (crushed(count)) {
          crushWedged(pig, count, emit)
          continue
        }
        if (!ejectDue(count)) continue
        const footing = createLocomotion(query, x, z, pig.heading, { y, obstruction: world.obstacles })
        footing.y = y
        footing.wedgedFrames = count.wedgedFrames
        footing.wedgeCarry = count.wedgeCarry
        world.tumbles.adopt(pig, footing)
        held.set(pig.id, { count: footing, own: false })
      }
    }
  }
}
