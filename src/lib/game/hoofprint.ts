// THE PRINT A HOOF LEAVES — the ground mark 0x44B2B0, type 3
// (`effects/hoof-print.md`; the mark itself is lib/game/groundMarks.ts).
//
// Every step of hoof 1 or 2 lays one: `Pig::Footstep` 0x475010 builds it beside
// the step's sound and puff, off the same point (0x4752E9, 0x475367). It is a
// dark-brown pair of marks, one of nine images picked and mirrored by the way the
// pig faces, half see-through for ten seconds.
//
// Its gates are its own, and not the puff's: the puff asks the TILE under the
// pig, and this asks the ART under the hoof whether it is water (0x44BCB9), so
// stone takes a print and throws no puff, and a water tile's painted bank takes
// both.
//
// Pure. Game space, Y-down.

import type { BattleEvent } from './events'
import { feetDown } from './footsteps'
import type { Pig } from './game'
import type { GroundMark } from './groundMarks'
import { laySquare } from './groundSquare'
import type { LaidSquare } from './groundSquare'
import { feetDownAt, swimClip } from './locomotion'
import type { Point } from './pose'
import type { TerrainQuery } from './terrain'
import { ANGLE_UNITS, yawOfHeading } from './targeting'

type Step = Extract<BattleEvent, { kind: 'stepped' }>

/** Half the square's side (`push 0x28`, 0x4752DD and 0x47535B). */
export const HOOFPRINT_HALF_SIDE = 0x28

/** How long one stays, hundredths of the battle clock (`push 0x3E8`, 0x4752D8 and
 * 0x475356). */
export const HOOFPRINT_LIFE = 0x3e8

/** The most its alpha byte gets to: half, for all but the last 1.28 s, which it
 * fades over (0x44B333, 0x44B442). */
export const HOOFPRINT_ALPHA = 0x80

/** Entries 18..26 of `EXPLTIMS.MAD`, the first for a pig facing along z and the
 * last for one facing along x (0x44B30C, 0x44BCF4; `[measured]`
 * `effects/hoof-print.py`). */
export const HOOFPRINT_IMAGES: readonly string[] = [3, 4, 5, 6, 7, 8, 9, 10, 11].map(
  (n) => `pcfx${String(n).padStart(3, '0')}`
)

/** How the print of a pig facing this way is drawn. */
export interface HoofprintLook {
  image: string
  /** The image runs along −x instead of +x. */
  mirrorU: boolean
  /** The image runs along −z instead of +z. */
  mirrorV: boolean
}

/**
 * The image for a yaw, 0..0xFFF: one of nine by how far the yaw is off the x
 * axis, `trunc(|cos| · 9)` and never past 8 (0x44BC92..0x44BCAC), mirrored into
 * the yaw's own quarter (0x44BCEF..0x44BD17).
 */
export function hoofprintLook(yaw: number): HoofprintLook {
  const step = Math.min(Math.trunc(Math.abs(Math.cos((yaw * 2 * Math.PI) / ANGLE_UNITS) * 9)), 8)
  return {
    image: HOOFPRINT_IMAGES[step],
    mirrorU: yaw > 0x400 && yaw < 0xc00,
    mirrorV: yaw < 0x800
  }
}

/** The square with its image turned round where the look says so
 * (0x44BEF4..0x44BF37, 0x44BF8B..0x44BFC3). */
const mirrored = (square: LaidSquare, look: HoofprintLook): LaidSquare => {
  for (const piece of square.pieces) {
    for (const corner of piece) {
      if (look.mirrorU) corner.u = 1 - corner.u
      if (look.mirrorV) corner.v = 1 - corner.v
    }
  }
  return square
}

/** The print of a hoof at this point under a pig facing this way, on the terrain
 * under it: a deck or a roof is not in it. */
export function layHoofprint(at: Point, heading: Pig['heading'], query: TerrainQuery): GroundMark {
  // The bone's point goes over in whole units (0x441077, 0x441096).
  const x = Math.trunc(at.x)
  const z = Math.trunc(at.z)
  const look = hoofprintLook(yawOfHeading(heading))
  const ground = (px: number, pz: number): number => query.height(px, pz)
  return {
    image: look.image,
    laid: mirrored(laySquare(x, z, HOOFPRINT_HALF_SIDE, ground), look),
    ground: ground(x, z),
    life: HOOFPRINT_LIFE,
    top: HOOFPRINT_ALPHA
  }
}

/** Who stepped, what it wears, and whose turn it is. */
export interface Stepper {
  pig: Pig
  clip: number | null
  acting: Pig
  /** The body of the building or vehicle the acting pig sits in
   * (lib/game/mountCentre.ts), or null for one on its own feet. */
  seat: Point | null
}

/** The acting pig's `[+0x382]`. One inside a mount has its own body at the
 * mount's every frame (0x4400B0, 0x49A490), so its feet are up in a building
 * that stands tall and down in a tank (`damage/dying-inside.md` § Where the body
 * is). */
const actingFeetDown = (query: TerrainQuery, { acting, seat }: Stepper): boolean =>
  seat === null ? feetDown(query, acting) : feetDownAt(query, seat.x, seat.y + acting.body.footOffset, seat.z)

/**
 * The print this step leaves, or null for a step that leaves none:
 *
 * - the whole body's (foot 0), which has no arm for one (0x4751DA..0x47527A) —
 *   a landing and a scuff are that;
 * - a swim's, clips 5, 6 and 0x4A (0x4752A5, 0x475323);
 * - one on water, by the art under the hoof (0x44BCB9);
 * - any at all while the feet of **the pig whose turn it is** are up. The builder
 *   is not told who stepped and asks the turn's pig (0x44BCD9), where the
 *   footstep itself asks the one stepping (0x4750CD): the exe's defect
 *   (docs/facts/exe-fixes.md). So another pig's step is refused by the acting
 *   one's jump, and taken while it is itself in the air.
 */
export function hoofprintOf(step: Pick<Step, 'foot' | 'at'>, by: Stepper, query: TerrainQuery): GroundMark | null {
  if (step.foot === 0 || swimClip(by.clip)) return null
  if (query.wateryArt(Math.trunc(step.at.x), Math.trunc(step.at.z))) return null
  if (!actingFeetDown(query, by)) return null
  return layHoofprint(step.at, by.pig.heading, query)
}
