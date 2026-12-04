// HOW A COMPUTER PIG AIMS A THROW — the brain's own dry run, until the exe's
// aim solver's lobbed branch is built (`ai/aim-solver.md` § The lobbed branch,
// row +0x10 not 1; docs/facts/computer-aim.md § Not built).
//
// The choice of WHAT to throw is the exe's (lib/game/shotPrice.ts,
// lib/game/planList.ts). How hard and how steep is solved here, from where the
// pig stands when it fires: the throw is flown through the engine's own
// ballistics (lib/game/grenade.ts, `advanceLob`) and the gauge — or, for the
// MORTAR, which has no gauge, the come-up — is bisected until it lands on the
// target. A throw out of reach goes at a full gauge.
//
// Deterministic: the dry run's rng is a constant — the fuse it jitters is not
// read — so the brain's stream is never touched (docs/ai.md).

import type { AiWorld } from './ai'
import { AIM_LIMIT, AIM_LOB } from './aim'
import { GAUGE_FULL } from './gauge'
import { advanceLob, lob, lobOf, skipOffWater } from './grenade'
import { skipsOnWater } from './waterContact'
import { weaponOf } from './weapons'

/** Where the hand is over the soles when a thing is thrown — the brain's
 * own model of the throw height, not the engine's bone. `[deliberate]`. */
export const THROW_RISE = 120

/** The least gauge the brain will throw at: under this the thing lands on
 * its own boots. `[deliberate]` (#360). */
export const LEAST_CHARGE = 0.15

/** From this wits up a pig TUNES the throw's pitch over a ridge; below it the
 * come-up stays the 45° start and only the charge is played. `[deliberate]`. */
export const TUNE_PITCH_WITS = 0.5

/** The come-ups a tuning pig tries, flattest first, in the aim's 4096-a-turn
 * units: 45°, 56.25°, 67.5° and 78.75°. The ladder stops at the first landing
 * within `PITCH_SLACK` of the target. */
const LOB_AIMS = [AIM_LOB, 640, 768, 896]
const PITCH_SLACK = 64

/** The dry run's step and its longest flight — a fuse is ~6 s. */
const SIM_STEP = 1 / 30
const SIM_SECONDS = 6

/** How many hops off the water the dry run follows — a guard, not a rule. */
const SKIP_LIMIT = 8

/** A throw, solved. */
export interface LobAim {
  /** The gauge fraction to hold, 0..1. */
  charge: number
  /** The come-up, aim units, when a tuned pitch beat the 45° start. */
  aim: number | null
  /** How long the dry run flew before it came down, seconds: the PLAN the
   * detonator is pressed on (lib/game/grunt.ts). */
  flight: number
}

const distance2d = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.hypot(a.x - b.x, a.z - b.z)

/** One throw from `from` at `charge` (gauge units) along `heading` at `aim`:
 * where it comes down, following the hops off water. */
function flight(
  world: AiWorld,
  from: { x: number; y: number; z: number },
  skill: number,
  heading: number,
  charge: number,
  aim: number
): { x: number; z: number; seconds: number } {
  const row = lobOf(skill)
  if (row === null) throw new Error(`flight: skill ${skill} is not a lobbed weapon`)
  const shot = lob(skill, { x: from.x, y: from.y - THROW_RISE, z: from.z }, heading, aim, charge, () => 0)
  if (shot === null) throw new Error(`flight: skill ${skill} made no throw`)
  let seconds = 0
  let skips = 0
  for (; seconds < SIM_SECONDS; seconds += SIM_STEP) {
    if (advanceLob(shot, SIM_STEP)) break
    // Y-DOWN: at or below the ground when y has grown past it. Over water
    // `groundAt` is the SURFACE, so this is the water contact too.
    if (shot.y < world.groundAt(shot.x, shot.z)) continue
    if (!world.wet(shot.x, shot.z)) break
    if (skips < SKIP_LIMIT && skipsOnWater(row.kind, shot)) {
      skipOffWater(shot)
      skips++
      continue
    }
    break
  }
  return { x: shot.x, z: shot.z, seconds }
}

/** **The throw from `from` at `target`**: its gauge, its come-up and its
 * flight. Null for a skill the engine does not throw. */
export function lobAim(
  world: AiWorld,
  skill: number,
  from: { x: number; y: number; z: number },
  target: { x: number; z: number }
): LobAim | null {
  if (lobOf(skill) === null) return null
  const away = distance2d(from, target)
  const heading = Math.atan2(target.x - from.x, target.z - from.z)
  if (!weaponOf(skill).power) {
    // A lob with no gauge is AIMED, not charged — the MORTAR: reach falls as
    // the pitch rises from the 45° floor (lib/game/aim.ts, `FLOOR_LOB`).
    let low = AIM_LOB
    let high = AIM_LIMIT
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2
      if (distance2d(from, flight(world, from, skill, heading, GAUGE_FULL, mid)) > away) low = mid
      else high = mid
    }
    const aim = Math.round((low + high) / 2)
    const landing = flight(world, from, skill, heading, GAUGE_FULL, aim)
    return { charge: 1, aim, flight: landing.seconds }
  }
  const aims = world.wits >= TUNE_PITCH_WITS ? LOB_AIMS : [AIM_LOB]
  let solved: { aim: number; charge: number; seconds: number; miss: number } | null = null
  for (const aim of aims) {
    const arc = distance2d(from, flight(world, from, skill, heading, GAUGE_FULL, aim))
    if (away > arc) continue
    // In the arc: the landing grows with the charge, so halve the interval
    // on which side of the target it comes down.
    let low = LEAST_CHARGE * GAUGE_FULL
    let high = GAUGE_FULL
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2
      if (distance2d(from, flight(world, from, skill, heading, mid, aim)) < away) low = mid
      else high = mid
    }
    const charge = (low + high) / 2
    const landing = flight(world, from, skill, heading, charge, aim)
    const miss = distance2d(landing, target)
    if (solved === null || miss < solved.miss) solved = { aim, charge, seconds: landing.seconds, miss }
    if (solved.miss <= PITCH_SLACK) break
  }
  if (solved === null) {
    const landing = flight(world, from, skill, heading, GAUGE_FULL, AIM_LOB)
    return { charge: 1, aim: null, flight: landing.seconds }
  }
  return {
    charge: solved.charge / GAUGE_FULL,
    aim: solved.aim === AIM_LOB ? null : solved.aim,
    flight: solved.seconds
  }
}
