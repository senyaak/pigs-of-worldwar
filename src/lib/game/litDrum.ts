// A LIT DRUM'S LOOK: the flash as it catches, effect 0x13, and the sparks it throws
// while it burns, effect 0x0A (lib/game/pickupDamage.ts says when).
//
// `[exe]` `effects/lit-drum.md` (the disasm repo). Neither reads a parameter row, so
// each is what its Init lays, at the point where it was made:
//
// - **0x13**, two particles of type 0x13 on one spot, still (0x488CB2): a pale grey glow
//   that swells, lifts and fades for fifteen frames. The exe means it to go on: its
//   update has an arm that lays two more a third of the time (0x48ACCB), at the drum it
//   is hung on. But a parent is looked for among the projectiles alone (0x48A5E1), so
//   the first update does not find the drum and parks the effect for good (0x48A607).
//   Built so: docs/facts/exe-fixes.md;
// - **0x0A**, three particles of type 0x0C on one spot (0x4889F0), thrown out level at
//   128 a frame along the heading, shrinking and falling for ten frames.
//
// An entry of the battle's list (lib/game/effectField.ts, `lit` and `spark`). Pure, game
// space (Y-down), stepped in whole exe frames.

import type { MoteKind } from './motes'
import { layMote, particleAt } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import { ANGLE_UNITS } from './targeting'

/** A spark on the frames where `rand() & 7` is 0 (0x465017). */
export const SPARK_CHANCE = 7
/** …up to 128 over or under the drum's middle (0x4650D4). */
export const SPARK_SPREAD = 128
/** Its noise's pitch: 95 and `rand() & 15` more (0x465107..0x46511B). */
export const SPARK_PITCH = 95
export const SPARK_JITTER = 0x0f

/** Type 0x13 (0x486EC3): the flash. */
export const FLASH_MOTE: MoteKind = {
  type: 0x13,
  size: 24,
  growth: 36,
  ageStep: 7,
  jitter: 40,
  gravity: -20,
  colour: [16, 16, 16],
  brightness: 0x10
}
export const FLASH_MOTES = 2
/** …of the thirty its id has room for (the count table, 0x487D34..0x488088). */
export const FLASH_ROOM = 30

/** Type 0x0C (0x486DBF): the spark. */
export const SPARK_MOTE: MoteKind = {
  type: 0x0c,
  size: 1,
  growth: -1,
  ageStep: 10,
  jitter: 1,
  gravity: 6,
  colour: [20, 20, 20],
  brightness: 0x1f
}
export const SPARK_MOTES = 3

/** Where a spark is thrown from, and off along which heading, 0..4095. */
export interface Spark {
  at: Point
  yaw: number
}

/** How far a spark goes a frame: the constructor's direction words, as they come
 * (0x487872..0x487890). */
const SPARK_SPEED = 128

/** The flash as Init leaves it at `at`. */
export function throwFlash(at: Point, array: ParticleArray): void {
  for (let n = 0; n < FLASH_MOTES; n++) layMote(array, () => particleAt(FLASH_MOTE, at))
}

/** A spark as Init leaves it. */
export function throwSpark({ at, yaw }: Spark, array: ParticleArray): void {
  const turn = (yaw * 2 * Math.PI) / ANGLE_UNITS
  const word = (part: number): number => Math.trunc(part * SPARK_SPEED) || 0
  const speed = { x: word(Math.cos(turn)), y: 0, z: word(Math.sin(turn)) }
  for (let n = 0; n < SPARK_MOTES; n++) layMote(array, () => particleAt(SPARK_MOTE, at, speed))
}
