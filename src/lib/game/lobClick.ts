// The CLICK a thrown grenade makes as it bounces: the last switch of the
// projectile's two contact handlers, the landscape's 0x4377D0 and an object's
// 0x4381F0, whose bounce arm (0x438103 and 0x43837B) plays 30 I_PICKUP for
// the grenade family (`anim/moment-sounds.md` § The grenade's bounce).
//
// - Which: kinds 24..33 and 37, the grenade family's rounds (ids 412..421)
//   and the medicine ball (425). Every other kind's arm of that switch is
//   another sound or none.
// - When: the contact's speed over 10 exe units a frame, and the projectile's
//   counter `[proj+0xC8]` over 3. The update counts it up once a frame
//   (0x435F39) and the arm zeroes it as it plays (0x43815E, 0x4383DA), so a
//   bounce is heard at most once in four frames however often it touches.
// - How loud: a tenth of the speed, up to 60; the pitch is `100 + (rand & 63)`,
//   which the ear rolls (audio/battle.ts, `lobBounce`).
// - Where: the ground, the water it skips off (the skip falls through into the
//   same switch, 0x437F10 → 0x437F4B → 0x43804B; `weapons/fire/water-skip.md`),
//   and any object but a pig: the object handler leaves a pig's body for
//   0x438462 before the switch (0x4382D6), and a blast's phantom for 0x4383E6
//   (`weapons/projectile-contacts.md`). The remake's grenade passes through a
//   pig, so nothing here asks.
//
// Pure: a lob, its row, an emit.

import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import type { Lob, Lobbed } from './grenade'

/** The kinds that take the bounce arm: 24..33 and 37 (byte maps 0x4381C4 and
 * 0x43856C, the same 43 bytes). */
const CLICK_KINDS: ReadonlySet<Lob['kind']> = new Set([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37])

/** The speed it must be OVER, exe units a frame (0x438107, 0x43837B). */
export const CLICK_SPEED = 10

/** The counter it must be OVER (0x43810C, 0x438384). */
export const CLICK_GAP = 3

/** The loudest a click is: 0x3C (0x43811A, 0x43839D). */
export const CLICK_LOUDEST = 0x3c

/** Whether a round of this kind clicks as it bounces. */
export const clicks = (kind: Lob['kind']): boolean => CLICK_KINDS.has(kind)

/**
 * The contact's speed as the handler reads it: `[contact+0x14]`, the length of
 * the velocity, chopped to a whole exe unit a frame (0x4AE390) and kept to its
 * low 16 bits (0x437852, 0x43827E). `speed` is units a second.
 */
export const contactSpeed = (speed: number): number => Math.trunc(speed * FRAME_SECONDS) & 0xffff

/** The click's volume for a contact of `speed`, exe units a frame: a tenth,
 * up to 60 (0x438115..0x438130). */
export const clickVolume = (speed: number): number => Math.min(CLICK_LOUDEST, Math.floor(speed / 10))

/**
 * One bounce of `shot` at `speed` (units a second, the length of its velocity
 * as it met the surface, before the response): the click, if its kind has one
 * and both gates pass, and the counter zeroed.
 */
export function clickOnBounce(shot: Lobbed, row: Lob, speed: number, emit: Emit): void {
  if (!clicks(row.kind)) return
  const exe = contactSpeed(speed)
  if (exe <= CLICK_SPEED || shot.sinceClick <= CLICK_GAP) return
  emit({ kind: 'lobBounced', at: { x: shot.x, y: shot.y, z: shot.z }, volume: clickVolume(exe) })
  shot.sinceClick = 0
}

/**
 * The update's count, once a frame (0x435F33..0x435F41). The world step pumps
 * the contacts before it walks the updates (0x4A8955, then 0x4A8982), so a
 * frame's bounce sees the count before that frame's own.
 */
export function countClickFrame(shot: Lobbed): void {
  shot.sinceClick++
}
