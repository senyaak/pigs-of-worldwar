// THE HEAVY-WEAPONS FAMILY IN THE SHOT'S ARM — GUNNER, BOMBARDIER and
// PYROTECH on foot in a game of one player (`ai/shot-arm.md` § The head, the
// flag at 0x44586F..0x4458A7; § The heavy family's second try,
// 0x445CEE..0x445D9E).
//
// The flag does two things in the arm 0x445820. It keeps the family from
// walking before it aims (lib/game/shotWalk.ts, `walksToShoot`). And it gives
// the family a second try after an aim that found no solution, where any
// other pig drops the shot at once for the next plan:
//
//   - not yet walked for this plan (`[ai+0x47C]` clear): the walk 0x447A50 is
//     called once (0x445D28), and on the step after the arm answers −2
//     without aiming again (0x445C7A → 0x445CEE → 0x445CFA → 0x445C8F..
//     0x445C9A): the shot is dropped (a pig in a building, `[pig+0x2EC]` 4,
//     would drop it without the walk, 0x445D15, but the family is on foot);
//   - walked already: the same aim again at once, from the same start to the
//     same point (0x445D37..0x445D67), which answers what it just answered,
//     so −2 (0x445D88 → 0x445C93): the shot is dropped.
//
// Pure: the brain's world in, the arm's way out.

import type { AiWorld } from './ai'

/** The ranks of the family, `[pig+0x19C]` 1..3 (0x44586F..0x44587C). */
const HEAVY = new Set([1, 2, 3])

/**
 * **The flag `heavy`** (0x44586F..0x4458A7): rank 1..3, inside nothing
 * (`[pig+0x170]` 0) and `[0x5206F0]` = 1, a game of one player — the campaign
 * and a one-player skirmish.
 */
export function isHeavyFamily(world: AiWorld): boolean {
  const me = world.acting
  return HEAVY.has(me.rank) && me.inside === null && world.players === 1
}

/** What the arm does after the aim found no solution. */
export enum FailedAim {
  /** −2 at once (0x445CEE → 0x445C8F..0x445C9A): anyone but the family. */
  Drop,
  /** The walk once, then −2 on the next step (0x445D0A..0x445D28). */
  Walk,
  /** The same aim again at once, the same answer, −2 (0x445D37..0x445D88). */
  AimAgain
}

/** **After an aim with no solution** (0x445CEE..0x445D13). `walked` is
 * `[ai+0x47C]`, the shot's walk walked. */
export function afterFailedAim(world: AiWorld, walked: boolean): FailedAim {
  if (!isHeavyFamily(world)) return FailedAim.Drop
  return walked ? FailedAim.AimAgain : FailedAim.Walk
}
