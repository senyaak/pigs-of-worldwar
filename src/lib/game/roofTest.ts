// THE ROOF TEST 0x44A310 — whether the computer's target stands on top of a
// building or a vehicle (`ai/inside.md` § Kinds 0x80 and 0x200, another
// building or a vehicle; read whole, 0x44A310..0x44A4F3).
//
// The scorer asks it of every building and vehicle it prices for getting in
// (kinds 0x80 and 0x200, 0x443044 and 0x443495), and a mount whose roof the
// target stands on is priced 0: the computer never climbs into the thing its
// target is standing on. The test is a height and a circle: the target no
// lower than the object's place, and within the object's radius of it on the
// flat.
//
// Pure: the target and the object's place in, an answer out. What the exe
// also leaves in `[ai+0x514]` for the shot's arm is not kept here.

import type { FieldPig } from './ai'
import { exeBodyY } from './aiGround'
import { toExeY } from './terrain'

/** An object's place and size as the roof test reads them. */
export interface Footprint {
  /** Its place, game space like the pigs': the remake counts heights down. */
  x: number
  y: number
  z: number
  /** Its body's shape `+0xC`, made whole and held to 16 bits
   * (0x44A383..0x44A393). */
  radius: number
}

/** 0x4AE390 then a 16-bit compare or `movsx`: a coordinate truncated to a
 * signed word. */
const word = (value: number): number => (Math.trunc(value) << 16) >> 16

/** What the exe adds to the radius squared before it compares, 100
 * (0x44A4B8). */
const SLACK = 100

/**
 * **0x44A310(target, object)**: the target's body no lower than the object's
 * place (0x44A361..0x44A375, the exe's heights counting up), and its flat
 * distance squared under the radius squared + 100 (0x44A447..0x44A4BF), each
 * coordinate a whole word and the sums the exe's 32-bit ones.
 */
export function standsOnTop(target: FieldPig, object: Footprint): boolean {
  if (word(exeBodyY(target.y)) < word(-toExeY(object.y))) return false
  const dx = word(target.x) - word(object.x)
  const dz = word(target.z) - word(object.z)
  const r = Math.trunc(object.radius) & 0xffff
  const flat = (Math.imul(dx, dx) + Math.imul(dz, dz)) | 0
  return flat < ((Math.imul(r, r) + SLACK) | 0)
}
