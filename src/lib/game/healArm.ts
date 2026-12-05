// THE HEAL BY HAND, PAST ITS STRIKE — kind 0x10's arm 0x446BF0, read whole
// (`ai/executor-arms.md` § The arms, 0x446BF0..0x446CAE).
//
// 52 HEALING HANDS runs the blow's arm 0x444CF0 (lib/game/blowWalk.ts), and
// on its FIRE the heal's arm counts `[ai+0x45C]` up and clears `[ai+0x460]`
// (0x446C77..0x446C98), so the turn goes on past the strike. From then on,
// for any skill but 33 (0x446C02..0x446C06), each frame:
//
// 1. the pig may not act (`Pig::MayAct` 0x467A10): it stands (0x446C08..0x446C18);
// 2. under 0x600 from the friend (0x4A8800, 0x446C1B..0x446C2B): the step back
//    0x44A9E0(record, 0) (0x446C2D..0x446C32; lib/game/stepBack.ts), whose
//    answer is the arm's;
// 3. farther: the head of the enemy list as the target (0x448F70(pig, 1),
//    0x446C3C..0x446C44) and a re-think with 0x2053 (0x446C49..0x446C54).
//
// The step back never answers −1 — it answers BACK or the re-think 0x444740,
// which answers 0 or a request (`ai/late-drop.md` § The re-think) — so the
// arm's −1 test after it (0x446C37) never sends it on to step 3.
//
// 17 MEDIC DART never reaches this: the fire never counts `[ai+0x45C]` for an
// unaimed weapon (`ai/fire.md` § 6, 0x448E54); 33 is excepted by name. So 52
// is the one skill that steps back.
//
// The count's test for 3 (0x446C93) is never met: the arm reaches the blow
// only with `[ai+0x45C]` at 0 (0x446BFE..0x446C00) and every reset clears it
// (0x444409), so the count is 1 after the strike and the hands are laid on
// once a plan.
//
// Pure: positions and the map's cells in, what the arm does out. The brain
// carries it out (lib/game/grunt.ts).

import { exeDistance } from './targetPick'
import type { MapCells } from './mapCells'
import { stepBack } from './stepBack'
import type { Backer, TurnBit } from './stepBack'

/** Under this from the friend the pig steps back: `cmp ax, 0x600; jae`
 * (0x446C27..0x446C2B), the 16-bit distance unsigned. */
export const STEP_BACK_WITHIN = 0x600

/** The re-think once the pig is that far off: shots, blows, heals, crates and
 * the special kit (`push 0x2053`, 0x446C4C). */
export const HEALED_MASK = 0x2053

/** The step back's own re-think: the blows alone (`push 2`, 0x44AAC7). */
export const BLOWS_MASK = 0x2

/** What the arm does this frame. */
export type AfterHeal =
  /** No `Pig::MayAct`: nothing (0x446C14). */
  | { kind: 'stand' }
  /** The step back found the pig's own tile water, a wall or a mine: a
   * re-think with `BLOWS_MASK` (0x44AAC7..0x44AACC). */
  | { kind: 'rethinkBlows' }
  /** BACK, with the turn bit or none (lib/game/stepBack.ts). */
  | { kind: 'back'; turn: TurnBit | null }
  /** The head of the enemy list as the target, and a re-think with
   * `HEALED_MASK`. */
  | { kind: 'rethinkHead' }

export interface AfterHealAsk {
  /** `Pig::MayAct` (lib/game/ai.ts, `AiFacts['mayAct']`). */
  mayAct: boolean
  /** The healer, its place, height and facing. */
  me: Backer & { y: number }
  /** The friend healed, the record's `+8`. */
  friend: { x: number; y: number; z: number }
  cells: MapCells
  /** `[ai+0x504]` as the last reset left it, asked only when the step back
   * runs. */
  coin: () => TurnBit
}

/** **0x446BF0 once `[ai+0x45C]` is set**, for 52: one frame. */
export function afterHeal(ask: AfterHealAsk): AfterHeal {
  if (!ask.mayAct) return { kind: 'stand' }
  if (exeDistance(ask.me, ask.friend) >= STEP_BACK_WITHIN) return { kind: 'rethinkHead' }
  const answer = stepBack(ask.cells, ask.me, true, ask.coin)
  return answer.kind === 'rethink' ? { kind: 'rethinkBlows' } : answer
}
