// THE COMPUTER LAYS A MINE OR A CHARGE — kind 0x2000's arm for 35 MINE, 36 AP
// MINE, 37 TNT and 38 SUPER TNT, 0x446010, read whole (`ai/executor-arms.md`
// § The arms, 0x446010..0x4463DD; kind 0x2000's switch 0x445E70 sends skill
// − 34 = 1..4 there).
//
// One exe frame of the arm, in its order:
//
// 1. The goal: the record's packed point when bit 3 of its flags is set
//    (0x4460A0..0x4460ED), else the target's own place (0x4460EF..0x446165).
//    The scorer writes the point only for 50, 57 and 34 (`ai/executor-arms.md`
//    § What was searched), so a charge's goal is always its target.
// 2. Bit 1 of the flags, a goal 768 aside (0x44617B..0x44621D), is never set:
//    no writer stores a value with it (the same search).
// 3. **Not laid yet** (bit 2 clear): the walk to the goal, radius 340
//    (0x446224..0x446249). Walking answers 0; no path −2, the plan dropped for
//    the next; "there" −1 goes on (0x4462B6).
// 4. **There**, nothing laid by this count yet: a pig in a swimming clip
//    makes for the shore once and stands after (`[ai+0x500]`,
//    0x4462E6..0x44630C, 0x4463B9); out of the water with that latch up it
//    turns to face the target and clears the latch (0x446317..0x44633F);
//    otherwise the skill is asked for (0x446342..0x446361), and with
//    `Pig::MayAct` and the mode not 0xB it presses FIRE, counts `[ai+0x45C]`
//    and sets bit 2 (0x446364..0x4463A1). Without them it answers −1: no
//    input, the plan kept (0x4463D5).
// 5. **There with `[ai+0x45C]` already counted**, for 35 alone: the count at
//    1 becomes 2 and the step answers 0; at 2 or more FIRE again with bit 2
//    set (0x4463A4..0x4463D0). Any other skill answers −1.
// 6. **Laid** (bit 2 set): within 3072 of the goal, the step back with 1,
//    which never tests the pig's own tile (0x44624B..0x446273; lib/game/
//    stepBack.ts); farther, with `[game+0x519]` up, a planted charge's wait,
//    it stands (0x446275..0x446287); with it down the target is set aside,
//    the head of the enemy list is the target and a re-think with 0x2043 runs
//    (0x446289..0x4462AD).
//
// The walk's own request word `[ai+0x11C]`, which step 4 waits on
// (0x4462BF..0x4462C7), is the walk's steering; the brain is asked again only
// once its walk is over, so it is clear there.
//
// The mode test of step 4 (0x446370..0x44637E) is not asked: the game is in
// mode 0xB from the press to the end of its clip, and the brain is asked
// nothing then, since `Pig::MayAct` is false through a press or a clip the
// pig committed to (lib/game/battle/waits.ts, `committed`), and the arm
// answers −1 for both.
//
// Pure: the pig, its goal and the controller's few fields in, the step out.
// The brain carries it out (lib/game/grunt.ts).

import { exeDistance } from './targetPick'
import type { Slot } from './inventory'
import type { MapCells } from './mapCells'
import { stepBack } from './stepBack'
import type { Backer, TurnBit } from './stepBack'

/** The walk's radius for a charge, 340 (0x44623A). */
export const CHARGE_RADIUS = 0x154

/** Under this from the goal, 3072, a laid charge's pig steps back
 * (0x446260..0x446265). */
export const CHARGE_STEP_BACK = 0xc00

/** 35 MINE, the one skill that presses twice (0x4463A4). */
const MINE = 35

/** A place in the remake's units: x and z, and the height `exeDistance` reads. */
export interface Place {
  x: number
  y: number
  z: number
}

/**
 * **The goal** (0x4460A0..0x446165): the record's packed point when it
 * carries one, its height the ground's there (0x4A5140), else the target.
 */
export const chargeGoal = (point: Place | null, target: Place): Place => point ?? target

/** What one frame of the arm reads. */
export interface ChargeAsk {
  /** The record's skill, 35..38. */
  skill: Slot['skill']
  /** Bit 2 of the record's flags `+0x10`: the charge laid (0x446392,
   * 0x4463C9). */
  laid: boolean
  /** `[ai+0x45C]`, the presses counted since the last reset. */
  presses: number
  /** `[ai+0x500]`, the shore's latch. */
  ashore: boolean
  /** The walk is behind the plan: it answers "there" (−1) from now on. */
  walked: boolean
  /** The pig, its place, height and facing. */
  me: Backer & { y: number }
  /** The goal (`chargeGoal`). */
  goal: Place
  /** 0x470160 on the pig's clip: 5, 6 or 0x4A, swimming (`ai/fire.md` § 1). */
  swimming: boolean
  /** The skill in hand, `[game+0x458]`, or null for none. */
  holding: Slot['skill'] | null
  /** `Pig::MayAct` 0x467A10 (lib/game/ai.ts, `AiFacts['mayAct']`). */
  mayAct: boolean
  /** `[game+0x519]`: a planted charge's wait is running (0x44627B). */
  waiting: boolean
  cells: MapCells
  /** `[ai+0x504]` as the last reset left it, asked only when the step back
   * finds the tile behind shut. */
  coin: () => TurnBit
}

/** What the arm does this frame. */
export type ChargeStep =
  /** The walk 0x444920 to the goal, radius `CHARGE_RADIUS`, the target its
   * `keep` (`[ai+0x108]` = the record's `+8`, 0x44601F). */
  | { kind: 'walk'; to: { x: number; z: number }; radius: number }
  /** No input this frame, the plan kept: 0, or −1 cut by the turn
   * (0x4417C7). */
  | { kind: 'stand' }
  /** `Pig::MakeForShore` 0x472DD0 and `[ai+0x500]` = 1; 0 (0x4462FD..0x44630C).
   * The brain orders it (lib/game/orders.ts, `shore`). */
  | { kind: 'shore' }
  /** 0x448860(record, 0): turn to face the target; facing, `[ai+0x500]` and
   * `[ai+0x111]` cleared and 0 (0x44631B..0x44633F). */
  | { kind: 'face' }
  /** The skill asked for: `skill << 24 | 0x20000` (0x446353..0x446361). */
  | { kind: 'hold'; skill: Slot['skill'] }
  /** FIRE, 0x20, with bit 2 set and `[ai+0x45C]` left at `presses`
   * (0x446380..0x446392, 0x4463C4..0x4463D0). */
  | { kind: 'press'; presses: number }
  /** 35's count from 1 to 2, and 0 (0x4463AA..0x4463B9). */
  | { kind: 'count' }
  /** The step back's BACK, with the turn bit or none (lib/game/stepBack.ts). */
  | { kind: 'back'; turn: TurnBit | null }
  /** The target set aside in `[ai+0x3C8]`, the head of the enemy list
   * (0x448F70(pig, 1)) as the target and a re-think with 0x2043. */
  | { kind: 'rethinkHead' }

/** **0x446010**: one frame of the arm for 35..38. */
export function chargeStep(ask: ChargeAsk): ChargeStep {
  const { goal } = ask
  if (ask.laid) {
    if (exeDistance(ask.me, goal) < CHARGE_STEP_BACK) {
      const answer = stepBack(ask.cells, ask.me, false, ask.coin)
      // With 1 the pig's own tile is not tested (0x44A9F5), so it never
      // re-thinks.
      if (answer.kind !== 'back') throw new Error('the step back with 1 re-thought')
      return answer
    }
    return ask.waiting ? { kind: 'stand' } : { kind: 'rethinkHead' }
  }
  if (!ask.walked) return { kind: 'walk', to: { x: Math.trunc(goal.x), z: Math.trunc(goal.z) }, radius: CHARGE_RADIUS }
  // There, `[ai+0x45C]` counted: 35 alone goes on (0x4463A4..0x4463D0).
  if (ask.presses !== 0) {
    if (ask.skill !== MINE) return { kind: 'stand' }
    if (ask.presses === 1) return { kind: 'count' }
    return { kind: 'press', presses: ask.presses }
  }
  if (ask.swimming) return ask.ashore ? { kind: 'stand' } : { kind: 'shore' }
  if (ask.ashore) return { kind: 'face' }
  if (ask.holding !== ask.skill) return { kind: 'hold', skill: ask.skill }
  if (!ask.mayAct) return { kind: 'stand' }
  return { kind: 'press', presses: ask.presses + 1 }
}
