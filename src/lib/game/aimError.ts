// THE COMPUTER'S AIM ERROR — the one skill the exe's computer has.
//
// `[exe]` `ai/aim-error.md`. No screen offers a level and the controller is
// built without one (0x441370). What changes between battles is how far the
// computer's shot strays from the aim it solved: after the solve, 0x446DF0
// pushes the charge, the pitch and the bearing each by a random amount whose
// size is set by one DIVISOR. The divisor comes from the shooting pig's rank
// tier, the number of sides, the range and the map id.
//
// Pure: the numbers in, the pushes out, every chance drawn from the stream
// the caller hands in (the brain's own, seeded off the battle's seed —
// lib/game/ai.ts, `roll`), never `Math.random`.
//
// On the campaign's second lap there is no error at all: the step returns
// first (0x446DF5), which the brain asks before it rolls (lib/game/grunt.ts,
// `AiFacts.secondLap`).
//
// An unaimed weapon, a gun, takes the light branch (`lightPushes`): built for a
// pig inside a building or a vehicle. On foot it is a `[gap]` in
// docs/facts/computer-aim.md, and so is the second-press window `[ai+0x488]`.

import { mapId } from './missions'
import { SKILL } from './skills'
import { tierOf } from './ranks'
import type { Pig } from './game'

/**
 * "An aimed weapon", the flag the aim step is handed: skills 19..34, 39..44
 * and 47..49 (`ai/aim-error.md` § 0x446DF0; computed by the callers at
 * 0x4454B6..0x4454E6 and 0x445836..0x44586A).
 */
export const isAimed = (skill: number): boolean =>
  (skill >= 19 && skill <= 34) || (skill >= 39 && skill <= 44) || (skill >= 47 && skill <= 49)

/** The tier every computer pig aims at in a game of more than one side,
 * whatever its rank (0x446E3C..0x446E47). */
export const SIDES_TIER = 2

/** What the divisor starts from: 8 − the tier (0x446E53). */
const DIVISOR_TOP = 8

/** One divisor step per this much range, exe units (0x446E66..0x446E73:
 * d/6 through 0x2AAAAAAB, then a shift by 9). */
export const RANGE_STEP = 3072

/** …and one step back per four map ids (`mapId >> 2`, 0x446E7D). */
const MAP_ID_SHIFT = 2

/** The aimed divisor's floor (0x446E84). */
export const DIVISOR_FLOOR = 2

/** What 28 MORTAR adds on top of the floor (0x446E8E). */
export const MORTAR_EXTRA = 5

/** The charge push's step: `(rand % e) · 64 + e` (0x446E97). */
const CHARGE_STEP = 64

/** The charge's ceiling, which is also where a push below 0 lands: the clamp
 * compares unsigned, so a charge pushed under 0 wraps above 0xFFF and comes
 * back as 0xFFF (0x446EC9..0x446ED4). */
export const CHARGE_TOP = 0xfff

/** What sets the divisor — one shot, as the aim step sees it. */
export interface AimShot {
  /** The skill fired. */
  skill: number
  /** The shooting pig's class, `[pig+0x19C]`. */
  rank: Pig['pigClass']
  /** How many sides the game is for, `[0x5206F0]`. */
  players: number
  /** The distance from the shooter to the target, exe units. */
  range: number
  /** The map's id, `[0x520700]`. */
  mapId: number
}

/**
 * The divisor 0x446DF0 sizes every push by.
 *
 * `8 − S`, where S is the shooter's tier (0x446E31) or 2 in any game of more
 * than one side (0x446E3C). An aimed weapon adds `range/3072 − mapId/4`
 * (0x446E66..0x446E82), floors it at 2 (0x446E84), and 28 MORTAR adds 5 on top
 * (0x446E8E).
 */
export function aimDivisor(shot: AimShot): number {
  const tier = shot.players > 1 ? SIDES_TIER : tierOf(shot.rank)
  const top = DIVISOR_TOP - tier
  if (!isAimed(shot.skill)) return top
  const far = Math.floor(shot.range / RANGE_STEP) - (shot.mapId >> MAP_ID_SHIFT)
  const floored = Math.max(DIVISOR_FLOOR, top + far)
  return shot.skill === SKILL.MORTAR ? floored + MORTAR_EXTRA : floored
}

/** The three pushes of a shot, each signed. */
export interface AimPush {
  /** On the charge, gauge units of 0xFFF. */
  charge: number
  /** On the pitch, aim units of 4096 a turn. */
  pitch: number
  /** On the bearing, the same units, taken off the solved word
   * (lib/game/grunt.ts): a negative one adds to it. */
  bearing: number
}

/** `rand % n`: a whole number 0..n−1 off the stream. A roll of exactly 1 (a
 * spec's rigged stream) is the top of the range, not past it. */
const draw = (n: number, roll: () => number): number => Math.min(n - 1, Math.floor(roll() * n))

/**
 * The aimed branch's three pushes for a divisor `e` (0x446E97..0x446FAD):
 *
 * - the charge by `(rand % e) · 64 + e`;
 * - the pitch by `e + 2 · (rand % e)`;
 * - the bearing by `e + 3 · (rand % e)`;
 *
 * each subtracted when a coin, `rand % 2`, comes up non-zero. `roll` is the
 * caller's stream, 0..1.
 */
export function aimPushes(divisor: number, roll: () => number): AimPush {
  const pick = (n: number): number => draw(n, roll)
  const signed = (size: number): number => (pick(2) === 0 ? size : -size)
  const charge = signed(pick(divisor) * CHARGE_STEP + divisor)
  const pitch = signed(divisor + 2 * pick(divisor))
  const bearing = signed(divisor + 3 * pick(divisor))
  return { charge, pitch, bearing }
}

/** The class whose light branch tosses a coin where the others draw one of
 * three (0x447046). */
const SCOUT = 8

/**
 * **The light branch's pushes** for an unaimed weapon and a divisor `e`
 * (0x447046..0x4470E0), or null for the draw that adds none:
 *
 * - `rand % 3`, a coin for a SCOUT; 0 is no error and no cut (0x44706F);
 * - the pitch by `e / 2`, added when a coin comes up non-zero (0x447075);
 * - the bearing by the same, with a coin of its own (0x4470A7): non-zero adds
 *   to the solved word (0x4470BA), so the push is negative (`AimPush`).
 *
 * The charge is not touched.
 */
export function lightPushes(divisor: number, rank: Pig['pigClass'], roll: () => number): AimPush | null {
  if (draw(rank === SCOUT ? 2 : 3, roll) === 0) return null
  const half = Math.trunc(divisor / 2)
  const pitch = draw(2, roll) === 0 ? -half : half
  const bearing = draw(2, roll) === 0 ? half : -half
  return { charge: 0, pitch, bearing }
}

/** The most a pig in a building is handed for a pitch, 45°. */
export const BUILDING_PITCH = 0x200

/**
 * **The cut of a pig in a building**: a pitch over 0x200 is 0x200
 * (0x446F2F..0x446F44, 0x4470E7..0x447101, and kind 0x20000's own
 * 0x4457BB..0x4457CB). Nothing holds one from below: a pillbox's pitch under
 * its barrel's −0x200 goes to the fire as it is (`ai/mount-pitch.md`).
 */
export const cutInBuilding = (pitch: number): number => Math.min(BUILDING_PITCH, pitch)

/**
 * A solved charge, gauge units, pushed: above 0xFFF it is 0xFFF, and so is
 * one pushed below 0 (`CHARGE_TOP`).
 */
export function pushedCharge(solved: number, push: number): number {
  const charge = solved + push
  return charge < 0 || charge > CHARGE_TOP ? CHARGE_TOP : charge
}

/**
 * The range the divisor reads: the distance between the shooter and the
 * target, 0x44E850 over the two positions, the height counted as the ground
 * is.
 */
export const exeRange = (
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number }
): number => Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)

/**
 * A map's id as the aim error reads it, `[0x520700]`: its index in the map
 * name table (lib/game/missions.ts), or 0 for a name the table does not hold —
 * the skirmish level arm's own answer for a level it cannot find
 * (0x42CA87..0x42CA8C).
 */
export function aimMapId(map: string): number {
  const id = mapId(map)
  return id < 0 ? 0 : id
}
