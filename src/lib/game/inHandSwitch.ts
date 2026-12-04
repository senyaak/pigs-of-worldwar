// THE WEAPON-IN-HAND HANDLER's two arms, 0x493BB0: which way a skill taken in
// hand turns the camera, and which skills putting away turns it back.
//
// Read whole in `weapons/fire/weapon-in-hand-camera.md` and
// `weapons/fire/weapon-in-hand-stamp.md` § 0x493BB0 read whole (the disasm
// repo). Mode 4's row (lib/game/handRow.ts) and the camera the targeting view
// opens from (lib/game/targetView.ts) both read it.
//
// Pure: a skill in, an arm out.

import type { Pig } from './game'

/** A skill in hand. */
export type Skill = NonNullable<Pig['holding']>

/** What taking a skill in hand does to the camera — the arm of the switch at
 * 0x493C0A it takes. */
export enum TakenArm {
  /** 0x493C25: `0x49F6F0(0)`, the blade row, then camera mode 4. */
  Blade = 'blade',
  /** 0x493C82: `0x49F6F0(1)` (0x493C89), the thrown row, then camera mode 4. */
  Thrown = 'thrown',
  /** 0x493C29: camera mode 9, the targeting view; no stamp. */
  Targeting = 'targeting',
  /** 0x493C9D, or no arm at all: the camera is left as it stood. */
  Nothing = 'nothing'
}

/**
 * Skills whose record +0x08 is 0 (0x4D7300 + skill·80 + 8): 0x493BB0 returns
 * at 0x493BD0 for them, so neither taking them in hand nor putting them away
 * reaches the switch — 53 MEDIC, 55 HIDE, 56 SHOCKWAVE, the two doors, 63 MAP
 * VIEW and 66 SURRENDER (its byte at 0x4D87A8).
 */
const OUT_OF_THE_SWITCH = new Set([53, 55, 56, 60, 61, 63, 66])

/**
 * A skill TAKEN IN HAND — 0x493BB0 with 1, its switch at 0x493C0A. The
 * blades and 51, 52, 54 take the blade arm; 14, 19..33 and 35..50 the thrown
 * one, and so does any skill past 64 the byte map does not cover (`ja` at
 * 0x493C14), 65 SKIP TURN; 34 and 57..59 take the targeting view; the guns,
 * 16 among them, 15..18, 62 and 64 take 0x493C9D, nothing.
 */
export function takenArm(skill: Skill): TakenArm {
  if (OUT_OF_THE_SWITCH.has(skill)) return TakenArm.Nothing
  if ((skill >= 1 && skill <= 5) || skill === 51 || skill === 52 || skill === 54) return TakenArm.Blade
  if (skill === 14 || (skill >= 19 && skill <= 33) || (skill >= 35 && skill <= 50) || skill > 64) return TakenArm.Thrown
  if (skill === 34 || (skill >= 57 && skill <= 59)) return TakenArm.Targeting
  return TakenArm.Nothing
}

/**
 * Whether a drawn skill PUT AWAY stamps the blade row and takes camera mode
 * 4 — 0x493BB0 with 0, from 0x493CD3: every skill but 62 does, 34 and 57..59
 * at 0x493D0F (`SetMode(4, 0)`), everything else at 0x493D2A
 * (`SetMode(4, 1)`, both at 0x493D38); 62 goes straight to the tail
 * (0x493D3D), and the skills out of the switch never get there.
 *
 * The put-away leaves the camera alone while a fire is pending (the press
 * flag `[game+0x45D]`, 0x493CF6 / 0x493D18). The remake's change of skill
 * comes from the menu or the computer's hand, neither of which runs between
 * a press and the hands being emptied, so that arm is not modelled.
 */
export function putAwayStamps(skill: Skill): boolean {
  return !OUT_OF_THE_SWITCH.has(skill) && skill !== 62
}
