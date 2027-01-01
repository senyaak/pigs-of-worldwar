// THE PRESS VIEW'S CLOCK: how long the camera stays on its press view after
// fire is pressed with a mine, a charge or one of the hero and scout skills.
//
// `Pig::Fire` asks for camera mode 0x10 on the press of 35..38 and 51..56,
// before anything else its arms do (0x469501 and 0x469518,
// `weapons/fire/press-camera.md` § Who asks for it). Nothing re-seats the
// subject, so the view stays on the acting pig, and no arm of the skills it
// covers makes a camera call of its own. What ends it is what comes after:
// the pig acts the skill out through the ten-frame fuse and the skill's clip,
// and then the game hands the camera on (§ How long it lasts).
//
// Where the view stands is lib/game/pressCamera.ts; this is only WHEN. Pure,
// seconds, like the rest of lib/game.

import { fromExeFrames } from './ballistics'
import type { Pig } from './game'
import { FIRE_FUSE } from './shot'

/** A skill id, as a pig holds one (lib/game/skills.ts names them). */
type Skill = NonNullable<Pig['holding']>

/**
 * What takes the camera when the skill's clip is over (§ What each hands on
 * to):
 *
 * - `weapon` — back to the weapon-in-hand view, mode 4: 35..38, 52, 54. The
 *   two charges whose record has a wait (37, 38) take the same mode down
 *   another arm of the same routine (0x494598..0x494622).
 * - `blast` — the blast camera, mode 2: 51 SUICIDE (0x47CC67) and 56
 *   SHOCKWAVE (0x47CD26).
 * - `still` — nothing: 53 MEDIC and 55 HIDE leave the game in mode 13 without
 *   touching the camera (0x494632), so the press view holds until everything
 *   has stopped moving and the turn moves on.
 */
export enum PressAfter {
  Weapon = 'weapon',
  Blast = 'blast',
  Still = 'still'
}

/** One skill's hold: its attack clip, how many frames that clip runs after
 * the fuse until it is over, and what takes the camera then. */
export interface PressHold {
  clip: number
  frames: number
  after: PressAfter
}

/**
 * **The skills that ask for the press view, and how long each holds it** —
 * the note's table (§ How long it lasts), counted by `press-camera.py` from
 * the skill record's attack clip (0x4D7320 + skill·80), the library's frame
 * step and the clip's own event rows.
 *
 * `frames` is to the END of the clip, not to the moment the skill acts: the
 * mines and charges go down on frame 9 and 52's hands land on frame 33, but
 * the game waits in mode 11 until the clip is spent (0x4951D2..0x4951ED), and
 * the view with it.
 */
export const PRESS_HOLD: ReadonlyMap<Skill, PressHold> = new Map<Skill, PressHold>([
  // The two mines and the two charges: clip 77, 28 frames.
  [35, { clip: 77, frames: 28, after: PressAfter.Weapon }],
  [36, { clip: 77, frames: 28, after: PressAfter.Weapon }],
  [37, { clip: 77, frames: 28, after: PressAfter.Weapon }],
  [38, { clip: 77, frames: 28, after: PressAfter.Weapon }],
  // 51 SUICIDE: clip 81, 53 frames, then the blast.
  [51, { clip: 81, frames: 53, after: PressAfter.Blast }],
  // 52 HEALING HANDS: clip 78, 74 frames, then the weapon in hand.
  [52, { clip: 78, frames: 74, after: PressAfter.Weapon }],
  // 53 MEDIC: clip 81, 53 frames, then held until all is still.
  [53, { clip: 81, frames: 53, after: PressAfter.Still }],
  // 54 PICK POCKET: clip 79, 51 frames, then the weapon in hand.
  [54, { clip: 79, frames: 51, after: PressAfter.Weapon }],
  // 55 HIDE: as 53.
  [55, { clip: 81, frames: 53, after: PressAfter.Still }],
  // 56 SHOCKWAVE: clip 81, 53 frames, then mode 2 on the pig itself.
  [56, { clip: 81, frames: 53, after: PressAfter.Blast }]
])

/** Whether pressing fire with `skill` asks for the press view. */
export const asksPressView = (skill: Pig['holding']): boolean => skill !== null && PRESS_HOLD.has(skill)

/**
 * How long the press view holds after the press, seconds: the ten-frame fuse
 * as the remake already times it (`FIRE_FUSE`, lib/game/shot.ts), then the
 * clip's frames at the engine's own frame (`fromExeFrames`, the conversion
 * every decoded frame count takes). Zero for a skill that does not ask.
 */
export const pressHoldSeconds = (skill: Pig['holding']): number => {
  const hold = skill === null ? undefined : PRESS_HOLD.get(skill)
  return hold === undefined ? 0 : FIRE_FUSE + fromExeFrames(hold.frames)
}

/** The press view while it is up: which skill asked, the seconds left of its
 * hold, and what takes the camera after. */
export interface PressView {
  skill: Skill
  left: number
  after: PressAfter
}

/** The press: the view goes up, or nothing does for a skill that does not
 * ask for it. */
export const pressBegins = (skill: Pig['holding']): PressView | null => {
  const hold = skill === null ? undefined : PRESS_HOLD.get(skill)
  if (hold === undefined || skill === null) return null
  return { skill, left: pressHoldSeconds(skill), after: hold.after }
}

/**
 * One frame of it. The view comes down when its hold has run out — except a
 * `still` one, which stays up with nothing left on its clock until the turn
 * is handed on (the caller clears it then). It comes down on the step AFTER the
 * hold's last: the game leaves mode 11 in the step after the one the clip ended in
 * (0x46E718, then 0x4951D2), and 54's shot, which lets the turn clock go, comes with
 * that end, so the clock may still run out under the view for a step
 * (`turns/run-out-camera.md`).
 */
export const pressTicks = (view: PressView | null, delta: number): PressView | null => {
  if (view === null) return null
  if (view.left <= 0 && view.after !== PressAfter.Still) return null
  return { ...view, left: Math.max(0, view.left - delta) }
}
