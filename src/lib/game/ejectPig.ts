// 62 EJECT PIG — a troop carrier's own cell, the passenger it puts out, and the
// chum a carrier driven into him takes aboard (`climbIn`).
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
// **The climb ends in a shot, as every door's does**: the pig update calls
// `Pig::Shoot` at the clip's end with the 60 the passenger was handed (0x46E3E9
// → 0x47361D), and Shoot's head lets the turn clock go for whichever pig it runs
// on (0x479FAF). So the clock EJECT's press stopped runs again once the
// passenger is out (`turns/clock-hold.md` § The door button).
//
// The occupant list is appended at its tail (0x49A382..0x49A3A8), so it runs in
// boarding order — and so does `Indoors.aboard`, which is what this asks.
//
// **A PHANTOM PICKED.** A pig whose climb into the carrier a hurt cut short is
// still on its list, on foot (`objects/climb-hit.md`, lib/game/battle/doorCut.ts).
// `Pig::Attack`'s 60 arm sends a pig not in state 3 to the vehicle IN arm
// (0x469BF6 → 0x469F21), whose mount is the pig's own door-scan answer
// `[pig+0x310]` (0x469F7F, 0x469FB4), listed again with no test (0x469FBA): it
// climbs into THAT vehicle from wherever it stands. With no answer the adder
// reads through a null mount and the exe crashes (0x49A324); the remake leaves
// the phantom where it is and nothing happens, an exe defect
// (docs/facts/exe-fixes.md) — `objects/climb-hit.md` § EJECT on the phantom.
//
// Pure rules plus the glides still running. Game space, Y-down.

import type { Anim } from './anim'
import { VEHICLE_DOOR } from './boardArm'
import { INOUT_CLIP } from './buildings'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import {
  DOOR_FROM,
  advanceCarry,
  carryIn,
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
import type { Building, Indoors } from './indoors'
import { copyLocomotion, createLocomotion } from './locomotion'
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
  indoors: Pick<Indoors, 'inside' | 'aboard' | 'leave' | 'doorScan' | 'mount' | 'list' | 'settle'>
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
  tumbles: Pick<Tumbles, 'adopt' | 'aloft' | 'drop' | 'has'>
}

export interface Ejects {
  /** The acting pig used EJECT: true when somebody is on the way out. */
  begin(acting: Pig): boolean
  /**
   * **A carrier driven into a pig of its side picks it up** (lib/game/ram.ts):
   * the pig is handed 60 with the carrier for its vehicle and fired
   * (0x478241, 0x4782B0..0x4782BD), the vehicle IN arm, so it climbs aboard from
   * where it was touched. **The crouch first, in the air too**: the arm's test of
   * a pig in the air (0x469F31..0x469F55) reads two flags the pick-up has just
   * lowered (0x47825F, 0x47827D), so one caught in the air hangs there through
   * it, its flight stilled (0x478247, 0x47824E). No test of the carrier's room: the arm lists it with none
   * (0x469FBA). It makes no sound of its own, where EJECT's does (0x46A4A3).
   */
  climbIn(pig: Pig, carrier: Building): void
  /** One frame of every pig on its way out or in; the pigs put out on a tile that
   * is not water, each of which raises the settle beat (0x47CAA0). */
  update(delta: number): Pig[]
  /** How many are still on their way out or in — a turn is not handed over on
   * top of one (lib/game/battle/waits.ts). */
  live(): number
  /** Whether this pig is climbing IN: its body is out of the physics
   * (0x46A0ED; lib/game/battle/bodies.ts, `climbingIn`), until it is thrown. */
  climbingIn(pig: Pig): boolean
  /** Whether this pig is on its way OUT, in state 3 until the clip ends. */
  leaving(pig: Pig): boolean
  /**
   * **This pig is thrown out of its climb in** (lib/game/battle/dropAndShove.ts,
   * `objects/climb-thrown.md`): its flight has it from here, back in the physics,
   * and it goes in where it was going once it is down and up again, still listed.
   */
  throwClimb(pig: Pig): void
  /** …and hurt before that, the climb is cut: 60 is shot and the pig stays on foot
   * and on the list (0x467BAA..0x467BD1). The pig, or null when it was in no thrown
   * climb. */
  cutThrown(pig: Pig['id']): Pig | null
  /** Whether this pig is on its way out or in: the glide has its place
   * (lib/game/standingWedge.ts leaves it to the glide). */
  has(pig: Pig): boolean
}

interface Glide {
  pig: Pig
  /** The footing the door writes, which is where the pig is drawn. */
  loco: LocomotionState
  carry: Carry | null
  /** A pig climbing IN, the mount it goes into and the footing it climbed from;
   * null for a passenger put out. */
  into: { mount: Building; footing: LocomotionState } | null
  /** Thrown out of its climb in: the flight has its place. */
  thrown: boolean
}

export function createEjects(parts: EjectParts, emit: Emit): Ejects {
  const { indoors, query, anim } = parts
  const glides: Glide[] = []

  /** The vehicle IN arm for a pig that is not the acting one, from where it is
   * (0x469F21..0x46A0ED). `inTheAir` is what its test 0x469F31..0x469F55 finds:
   * such a pig has no crouch, and glides at once. */
  const vehicleIn = (pig: Pig, mount: Building, inTheAir: boolean): void => {
    // Out of its flight: the arm takes the body out of the physics (0x46A0ED).
    parts.tumbles.drop(pig)
    const loco = createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
      y: pig.position.y,
      obstruction: parts.way(pig)
    })
    loco.y = pig.position.y
    const footing = copyLocomotion(loco)
    indoors.list(pig, mount)
    const carry = carryIn(mount, loco, clipSeconds(parts.clips[INOUT_CLIP]), inTheAir)
    anim.playOnce(pig, INOUT_CLIP, inTheAir ? DOOR_FROM : 0)
    glides.push({ pig, loco, carry, into: { mount, footing }, thrown: false })
  }

  /** The phantom handed 60: the vehicle IN arm onto its own scan's vehicle;
   * none named, nothing. */
  const phantomIn = (pig: Pig, carrier: Building): boolean => {
    const named = indoors.doorScan(pig).vehicle
    if (named === null) return false
    const mount = indoors.mount(named)
    if (mount === null) throw new Error(`eject: pig ${pig.id} names vehicle ${named}, which is off the map`)
    // Its flags are as they were: nothing on EJECT's way there writes them.
    vehicleIn(pig, mount, parts.tumbles.aloft(pig))
    // …and the arm's own sound, once `Pig::Fire` has come back (0x46A4A3).
    emit({ kind: 'pigEjected', pig: pig.id, building: carrier.id })
    return true
  }

  return {
    climbIn: (pig, carrier) => vehicleIn(pig, carrier, false),
    begin(acting) {
      const carrier = indoors.inside(acting)
      if (!carrier || carrier.mount !== 'vehicle') return false
      const who = ejectWho(indoors.aboard(carrier.id), acting.id)
      const pig = who === null ? undefined : parts.pigs().find((one) => one.id === who)
      if (!pig) return false
      if (indoors.inside(pig) === null) return phantomIn(pig, carrier)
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
      glides.push({ pig, loco, carry, into: null, thrown: false })
      emit({ kind: 'pigEjected', pig: pig.id, building: carrier.id })
      return true
    },
    update(delta) {
      const setDown: Pig[] = []
      for (let i = glides.length - 1; i >= 0; i--) {
        const glide = glides[i]
        const { pig, loco } = glide
        if (glide.thrown) {
          // Down, and up again: the tumbling clip never runs out in the air, and the
          // get-up after it is the climb's last (0x46E5E6..0x46E5F4, 0x4714E7).
          if (parts.tumbles.has(pig)) continue
          Object.assign(loco, pig.position, { heading: pig.heading })
        }
        if (glide.carry && !advanceCarry(glide.carry, loco, delta)) glide.carry = null
        pig.position.x = loco.x
        pig.position.y = loco.y
        pig.position.z = loco.z
        if (glide.carry || anim.animating(pig)) continue
        glides.splice(i, 1)
        // The clip's end is the shot of 60, before the toggle puts the pig out or
        // in (0x47361D; 0x479FAF ahead of 0x47C8A6): the turn clock runs again.
        emit({ kind: 'shot', pig: pig.id, skill: VEHICLE_DOOR })
        // A climb in ends inside: the toggle's IN half seats it through
        // `[pig+0x170]` and lists nothing more (0x47CAB0).
        if (glide.into !== null) {
          indoors.settle(pig, glide.into.mount, glide.into.footing)
          continue
        }
        if (!query.isWater(loco.x, loco.z)) setDown.push(pig)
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
      return setDown
    },
    live: () => glides.length,
    climbingIn: (pig) => glides.some((glide) => glide.pig === pig && glide.into !== null && !glide.thrown),
    leaving: (pig) => glides.some((glide) => glide.pig === pig && glide.into === null),
    throwClimb(pig) {
      const glide = glides.find((one) => one.pig === pig && one.into !== null)
      if (glide === undefined) throw new Error(`eject: pig ${pig.id} is thrown out of a climb it is not in`)
      glide.thrown = true
      glide.carry = null
    },
    cutThrown(id) {
      const at = glides.findIndex(({ pig, thrown }) => thrown && pig.id === id)
      if (at < 0) return null
      const [{ pig }] = glides.splice(at, 1)
      emit({ kind: 'shot', pig: pig.id, skill: VEHICLE_DOOR })
      return pig
    },
    has: (pig) => glides.some((glide) => glide.pig === pig)
  }
}
