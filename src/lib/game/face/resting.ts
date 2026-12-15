// A pig's own RESTING EYES — the eyes the default arm gives it half the time
// (./pick.ts), so the pigs have characters: some rest wide-eyed, some angry, a
// few with their eyes shut.
//
// The exe sets `[pig+0x1EA]` once, from the constructor (0x466B4A), in
// 0x472860: a table over the pig's LANGUAGE `[pig+0x1E9]` (rows, 0..5, jump
// table 0x472924) and its IDENTITY `[pig+0x1E8]` (columns, 0..8, rows
// 0x47293C..0x4729F0), and relaxed when either is out of range
// (`anim/faces.md` in the disasm repo).
//
// Both bytes are the roster slot's (`speech/pigs.md`): the identity is the
// name row's, the one the pig's voice is numbered by plus one, and the
// language is `Team::SkinOf` of its nation. A Team Lard pig's nation here is
// the one its NAME ROW carries, 0..5 and never Lard (lib/game/lardRoll.ts), so
// its eyes are in the table like anyone's (`anim/faces.md` § A Lard pig's R).
//
// Pure.

import type { Pig } from '../game'
import { skinOf } from '../nations'
import { Eyes } from './pick'

const { Relaxed: R, Shut: S, Pained: P, Wide: W, Angry: A } = Eyes

/** 0x47293C..0x4729F0, a row per language, identity across. */
const RESTING: readonly (readonly Eyes[])[] = [
  [W, W, P, A, R, A, R, P, S], // 0 English
  [A, W, P, R, A, R, R, A, W], // 1 American
  [R, A, W, A, P, R, R, P, W], // 2 French
  [A, P, R, W, R, A, R, P, A], // 3 German
  [A, W, S, R, A, W, R, P, W], // 4 Russian
  [R, S, R, W, P, P, A, W, A] // 5 Japanese
]

/** How many identities a row holds: nine, 0..8 (0x472888). */
const IDENTITIES = 9

/** The table read straight: relaxed outside it (0x472870, 0x472888). */
export function restingEyes(language: number, identity: number): Eyes {
  if (language < 0 || language >= RESTING.length) return R
  if (identity < 0 || identity >= IDENTITIES) return R
  return RESTING[language][identity]
}

/** A pig's resting eyes, from its voice and the nation its name comes from
 * (lib/game/game.ts). */
export const restingEyesOf = ({ voice, origin }: Pick<Pig, 'voice' | 'origin'>): Eyes =>
  restingEyes(skinOf(origin), voice - 1)
