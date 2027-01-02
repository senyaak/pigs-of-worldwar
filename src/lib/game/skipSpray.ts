// WHAT A PROJECTILE'S SKIP OFF WATER LEAVES, effect 0x0D: twenty grey droplets thrown up
// from the spot, which arc, fall and are gone together.
//
// `[exe]` `weapons/fire/water-skip.md` § What the skip leaves: effect 0x0D (the disasm
// repo). The skip's arm makes one at the contact (0x437EA8, 0x437ED1). Its Init 0x488B4F
// lays as many as the array has slots, all at the one point, each with a velocity of its
// own; it reads no parameter row, has no update arm and leaves its y where it is, where
// the splash's, 0x0E, is put on the water (0x488C19).
//
// An entry of the battle's list (lib/game/effectField.ts, `spray`). Pure, game space
// (Y-down), stepped in whole exe frames.

import type { MoteKind } from './motes'
import { layMote, particleAt } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'
import type { Random } from './random'

/** The effect's id. */
export const SPRAY_ID = 0x0d

/** Its particle, type 0x0F (0x486E47): small and grey, falling, gone on its fifth step. */
export const SPRAY_MOTE: MoteKind = {
  type: 0x0f,
  size: 1,
  growth: 0,
  ageStep: 0x14,
  jitter: 5,
  gravity: 10,
  colour: [16, 16, 16],
  brightness: 0x10
}

/** How many: the count table's twenty for the id (0x487D34..0x487EA0). */
export const SPRAY_ROOM = 20

/** Each level axis, −10..+9 a frame (0x488BB4..0x488BC2, 0x488BD8..0x488BE6)… */
const LEVEL_FROM = -10
const LEVEL_SPAN = 20
/** …and up, 20..49 (0x488BC5..0x488BD3). */
const UP_FROM = 20
const UP_SPAN = 30

/** The spray as Init leaves it at `at`. Each droplet's three rolls are drawn ahead of its
 * spawn, z first, then up, then x. */
export function throwSkipSpray(at: Point, array: ParticleArray, random: Random): void {
  const roll = (from: number, span: number): number => from + Math.floor(random() * span)
  for (let n = 0; n < array.room; n++) {
    const z = roll(LEVEL_FROM, LEVEL_SPAN)
    const up = roll(UP_FROM, UP_SPAN)
    const x = roll(LEVEL_FROM, LEVEL_SPAN)
    layMote(array, () => particleAt(SPRAY_MOTE, at, { x, y: -up, z }))
  }
}
