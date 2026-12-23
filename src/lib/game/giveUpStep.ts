// The give-up's last step: how a computer turn that has nothing left to do
// ends (`ai/late-drop.md` § An empty list; `ai/inside.md` § A failed plan,
// and the give-up, step 4; read whole 0x44A0C1..0x44A16A).
//
// Every way the computer's turn runs out of plans ends here: the think or a
// re-think that lists nothing on a target that is not a friend, the late
// drop's re-think among them, and the give-up with no target left. The step
// asks for a skill and, once it is in hand, waits:
//
//   - the skill is 55 HIDE for a pig of class 8, 9 or 10 (the SCOUT, the
//     SNIPER, the SPY) on foot, and 65 SKIP TURN for any other class or for
//     those three inside a building or a vehicle (the class `[pig+0x19C]`
//     against 8 and 10, 0x44A0CE..0x44A0DC; on foot `[pig+0x170]` clear,
//     0x449FE3..0x449FE5, 0x44A0DE);
//   - while that skill is not in hand the clock is stamped and the skill
//     asked for, on every step (0x44A0E2..0x44A118), so the second counts from
//     the last step the hand did not hold it;
//   - with it in hand nothing is answered until more than 100 hundredths have
//     passed since the stamp and `Pig::MayAct` agrees (0x44A11B..0x44A138);
//     then FIRE (0x44A13A..0x44A154). That is 65's end alone: the request for
//     55 fires it by itself (0x4906A7, lib/game/battle/menuFire.ts), and the
//     turn is spent before the wait is over.
//
// Classes 8..10 hold 55 unlimited in their own kits and in their family's
// record 20 (lib/game/kits.ts), so the HIDE asked for is one they carry. The
// request puts the skill in hand without looking at the slots (the mode
// machine's writer 0x490664, `weapons/skill-in-hand.md` writer 3), as the
// seat's `hold` does (lib/game/battle/core.ts).
//
// Pure: the step's answer from what it is shown.

import { SKILL } from './skills'
import type { Pig } from './game'
import type { Slot } from './inventory'

/** The give-up's wait, hundredths of the battle clock `[0x520878]`: FIRE only
 * once MORE than this has passed since the stamp (0x44A129, `cmp ecx, 0x64`). */
export const GIVE_UP_WAIT = 100

/** The first and last class that hides instead of skipping (0x44A0CE, 0x44A0D9). */
const HIDERS_FROM = 8
const HIDERS_TO = 10

/** The skill the give-up asks for: 55 HIDE for classes 8..10 on foot, else 65
 * SKIP TURN (0x44A0CE..0x44A0ED, 0x44A10F). */
export const giveUpSkill = (rank: Pig['pigClass'], onFoot: boolean): Slot['skill'] =>
  onFoot && rank >= HIDERS_FROM && rank <= HIDERS_TO ? SKILL.HIDE : SKILL.SKIP_TURN

/** What the step is shown. */
export interface GiveUpAsk {
  /** `[pig+0x19C]`. */
  rank: Pig['pigClass']
  /** `[pig+0x170]` clear: in no building and no vehicle. */
  onFoot: boolean
  /** `[game+0x458]`, the skill in hand, or null for none. */
  holding: Pig['holding']
  /** The battle clock `[0x520878]`, hundredths. */
  clock: number
  /** `[ai+0x498]`, the clock the last step that asked stamped, or null when
   * no step of this turn has asked yet. */
  stamp: number | null
  /** `Pig::MayAct` 0x467A10 (lib/game/ai.ts, `AiFacts['mayAct']`). */
  mayAct: boolean
}

/** The step's answer. */
export type GiveUpStep =
  /** The skill asked for, the clock stamped (0x44A0E7..0x44A0F2,
   * 0x44A104..0x44A10F). */
  | { kind: 'hold'; skill: Slot['skill']; stamp: number }
  /** Nothing yet: 0 (0x44A164..0x44A167). */
  | { kind: 'wait' }
  /** FIRE (0x44A149..0x44A154). */
  | { kind: 'fire' }

/** **0x44A0C1**: one step of the give-up's last step. */
export function giveUpStep(ask: GiveUpAsk): GiveUpStep {
  const skill = giveUpSkill(ask.rank, ask.onFoot)
  // A turn's first ask always stamps: the hands are emptied at every new turn
  // (`weapons/skill-in-hand.md` writer 2), and nothing else in the
  // controller asks for 55 or 65, so the skill is never in hand unasked.
  if (ask.holding !== skill || ask.stamp === null) return { kind: 'hold', skill, stamp: ask.clock }
  if (ask.clock - ask.stamp <= GIVE_UP_WAIT || !ask.mayAct) return { kind: 'wait' }
  return { kind: 'fire' }
}
