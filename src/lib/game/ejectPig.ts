// 62 EJECT PIG — a troop carrier's own cell, and the passenger it puts out.
//
// `[exe]` `skills/menu.md` § 62 EJECT PIG and § A vehicle's magazine. The two
// carriers, AMLAUNCH and CARRY, fill the first cell of their magazine with
// {62, 0} (0x499C15, 0x499C1F), and the amount is kept as the number of pigs
// aboard besides the first: `Vehicle::AddOccupant` writes the occupant count
// into it BEFORE adding the new pig (0x49A324..0x49A339), and its mirror takes
// one off while it is above nought (0x49A3E3..0x49A3FD). A cell of amount 0 is
// listed and cannot be chosen (0x493333), so the pig alone at the wheel sees
// EJECT and cannot take it.
//
// **Used, it puts ANOTHER pig out**, through the door that pig would use itself.
// The arm is `Pig::Attack`'s 0x46A3FD..0x46A4C4: it takes the pig in the LAST
// node of the carrier's occupant list unless that is the acting pig, and then
// the one in the node just before the acting pig's; it hands that pig 60
// VEHICLE INOUT and starts it (0x46A45A..0x46A46C) — the vehicle OUT arm,
// 0x469BF6, clip 7 and the glide off the hull's side (lib/game/doorway.ts); and
// it plays bank index 46 (0x46A4A3). The pig that used it stays aboard, and
// nothing of its own is spent: the cell's amount is the occupant count's to
// change, never the spend's (0x46982B).
//
// The occupant list is appended at its tail (0x49A382..0x49A3A8), so it runs in
// boarding order — and so does `Indoors.aboard`, which is what this asks.
//
// Pure rules plus the glides still running. Game space, Y-down.

import type { Anim } from './anim'
import { INOUT_CLIP } from './buildings'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import {
  DOOR_FROM,
  advanceCarry,
  carryOut,
  clearHeight,
  doorwayStart,
  exitHeading,
  exitSpot,
  heightOnLeaving,
  wedgeOnLeaving
} from './doorway'
import type { Carry } from './doorway'
import type { Emit } from './events'
import type { Pig } from './game'
import type { Indoors } from './indoors'
import { createLocomotion } from './locomotion'
import type { LocomotionState } from './locomotion'
import type { Obstruction } from './obstacles'
import type { TerrainQuery } from './terrain'
import type { Tumbles } from './tumble'
import { setWedge } from './wedge'

/**
 * The carrier's EJECT cell's amount: the pigs aboard besides the first.
 *
 * `[exe]` 0x49A324..0x49A339 writes the count before the new pig is added, and
 * 0x49A3E3..0x49A3FD takes one off a leaving pig's while it is above nought, so
 * with anyone aboard it is one short of them.
 */
export const ejectAmount = (aboard: number): number => Math.max(0, aboard - 1)

/**
 * Which pig EJECT puts out, by id, out of the carrier's occupants in boarding
 * order — or null when there is nobody but the pig asking.
 *
 * `[exe]` 0x46A3FD..0x46A437: the last aboard, unless that is the acting pig;
 * then 0x46A43D..0x46A458: the one aboard just before it, which with the acting
 * pig last is the one before last. With the acting pig alone the arm's second
 * walk would read through an empty node; the cell's amount of 0 is what keeps it
 * from ever being reached (0x493333), and the remake answers nobody.
 */
export function ejectWho(aboard: readonly Pig['id'][], acting: Pig['id']): Pig['id'] | null {
  if (aboard.length < 2) return null
  const last = aboard[aboard.length - 1]
  return last !== acting ? last : aboard[aboard.length - 2]
}

export interface EjectParts {
  indoors: Pick<Indoors, 'inside' | 'aboard' | 'leave'>
  /** Every pig on the map. */
  pigs: () => Pig[]
  query: TerrainQuery
  /** What a pig leaving is raised over: everything solid, and every pig still in
   * the world but this one (the vehicle OUT arm's `0x479690`). */
  way: (leaving: Pig) => Obstruction
  anim: Pick<Anim, 'playOnce' | 'animating'>
  clips: ClipTiming[]
  /** Where a pig the glide leaves in the air goes on falling, and where one it
   * stands on a wall tile is thrown off it. */
  tumbles: Pick<Tumbles, 'adopt'>
}

export interface Ejects {
  /** The acting pig used EJECT: true when somebody is on the way out. */
  begin(acting: Pig): boolean
  /** One frame of every pig being put out. */
  update(delta: number): void
  /** How many are still on their way out — a turn is not handed over on top of
   * one (lib/game/battle/waits.ts). */
  live(): number
  /** Whether this pig is on its way out: the glide has its place
   * (lib/game/standingWedge.ts leaves it to the glide). */
  has(pig: Pig): boolean
}

interface Glide {
  pig: Pig
  /** The footing the door writes, which is where the pig is drawn. */
  loco: LocomotionState
  carry: Carry | null
}

export function createEjects(parts: EjectParts, emit: Emit): Ejects {
  const { indoors, query, anim } = parts
  const glides: Glide[] = []

  return {
    begin(acting) {
      const carrier = indoors.inside(acting)
      if (!carrier || carrier.mount !== 'vehicle') return false
      const who = ejectWho(indoors.aboard(carrier.id), acting.id)
      const pig = who === null ? undefined : parts.pigs().find((one) => one.id === who)
      if (!pig) return false
      const footing = indoors.leave(pig)
      if (!footing) return false
      // The vehicle OUT arm, as the door beat runs it for the acting pig
      // (lib/game/battle/doors.ts): out of the hull's middle, turned the arm's
      // way, and off to its side, raised over whatever is in the way.
      const loco = doorwayStart(carrier, footing)
      loco.heading = exitHeading(carrier)
      pig.heading = loco.heading
      pig.position = { x: loco.x, y: loco.y, z: loco.z }
      const { x, z } = exitSpot(carrier, loco)
      const to = { x, y: clearHeight(query.height(x, z), parts.way(pig), x, z), z }
      const carry = carryOut(loco, to, clipSeconds(parts.clips[INOUT_CLIP]))
      anim.playOnce(pig, INOUT_CLIP, DOOR_FROM)
      glides.push({ pig, loco, carry })
      emit({ kind: 'pigEjected', pig: pig.id, building: carrier.id })
      return true
    },
    update(delta) {
      for (let i = glides.length - 1; i >= 0; i--) {
        const glide = glides[i]
        const { pig, loco } = glide
        if (glide.carry && !advanceCarry(glide.carry, loco, delta)) glide.carry = null
        pig.position.x = loco.x
        pig.position.y = loco.y
        pig.position.z = loco.z
        if (glide.carry || anim.animating(pig)) continue
        glides.splice(i, 1)
        // The clip's end: within reach of the ground, or under it, he is stood
        // on it; left higher, he falls from there (doorway.ts,
        // `heightOnLeaving`, 0x47C94D).
        const ground = query.height(loco.x, loco.z)
        const y = heightOnLeaving('vehicle', ground, loco.y)
        // …and stood on a wall tile, he is on the wedge clock already, past the
        // throw, as the acting pig is (lib/game/battle/doors.ts): the toggle does
        // it for whichever pig it stands down (0x47CA0E..0x47CA1E), and the next
        // frame's pig update hops him off (0x46D8A9). The flights step him, which
        // is the frame after the clip ran out.
        const wedged = wedgeOnLeaving('vehicle', ground, loco.y, !query.walkable(loco.x, loco.z))
        pig.position.y = y
        if (y === ground && wedged === 0) continue
        const footing = createLocomotion(query, loco.x, loco.z, loco.heading, {
          y,
          obstruction: parts.way(pig)
        })
        footing.y = y
        setWedge(footing, wedged)
        if (y !== ground) footing.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
        parts.tumbles.adopt(pig, footing)
      }
    },
    live: () => glides.length,
    has: (pig) => glides.some((glide) => glide.pig === pig)
  }
}
