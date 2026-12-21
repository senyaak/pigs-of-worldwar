// The ROLLER GRENADE's own gravity switch: off at a landing, back on the
// tenth update after it.
//
// Kind 31 (skill 22) is born with gravity like every lob (row +0x24 = 1), but
// the landscape handler's landing code takes it off at every contact that
// reaches it, and kind 31's own arm of the update gives it back once the
// count it zeroes there comes to exactly 10
// (`weapons/fire/weightless-skim-rows.md` § The ROLLER):
//
// - the landing: the first kind switch of the landing code (0x437F4B) sends
//   kind 31 to 0x437F6C, which takes gravity off (0x4AA100 at 0x437F6E) and
//   zeroes the count `[proj+0xB0]` (0x437F73);
// - the update: kind 31's arm (0x436316..0x436344) adds 1 to the count every
//   update, in any state (0x43632E), and gives gravity back (0x4AA0D0 at
//   0x43633F) when it is exactly 10 (0x436334). The count's only other writer
//   is the constructor's zero (0x432134).
//
// A world frame steps the bodies, then pumps the contacts, then runs the
// updates (0x4A8945, 0x4A8955, 0x4A895A), so the landing's own update leaves
// the count at 1, the nine steps after the landing's step have no gravity, and
// the tenth has it. During the throw the tenth update gives back a gravity the
// body already has, which changes nothing (0x4164FD..0x4164FF skips a force
// already listed; `weapons/fire/roller-dry-ground.md` § The rule, per touch).
//
// Pure: a lob and its row.

import type { Lob, Lobbed } from './grenade'

/** The ROLLER's row of the projectile table: kind 31, what skill 22 throws
 * (id 419, lib/game/grenade.ts). */
export const ROLLER_KIND: Lob['kind'] = 31

/** The count at which the ROLLER's update gives gravity back: exactly 10
 * (`cmp eax, 0xA` at 0x436334, and the call only on equal). */
export const GRAVITY_BACK_AT = 10

/** The landing code's arm for kind 31 (0x437F6C..0x437F73): gravity off and
 * the count zeroed. Every other kind's arm leaves its gravity alone. */
export function landingDropsGravity(shot: Lobbed, row: Lob): void {
  if (row.kind !== ROLLER_KIND) return
  shot.weightless = true
  shot.gravityCount = 0
}

/** Kind 31's arm of the update, once a frame after the frame's contacts
 * (0x436316..0x436344): one up, and gravity back on the count of 10. */
export function countGravityFrame(shot: Lobbed, row: Lob): void {
  if (row.kind !== ROLLER_KIND) return
  shot.gravityCount++
  if (shot.gravityCount === GRAVITY_BACK_AT) shot.weightless = false
}
