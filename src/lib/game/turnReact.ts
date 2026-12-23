// What a pig plays when its turn opens, when the sergeant has spoken at the
// turn's end, and when it has reached its drop point: three more arms of
// `Pig::React(kind)`, 0x472320 (`anim/idle.md` in the disasm repo, § The
// reaction picker). The arms the turn-end pass reaches for the hurt are
// lib/game/reaction.ts.
//
// Each arm writes a clip and a repeat count and ends in the shared tail
// 0x4727F8, `SetAnim(clip, 0, count, 1)` (0x4727F8..0x47280B): the clip starts
// over from its first frame, forward, for that many passes. Every clip here is
// one the standing state counts as idle (0x471FC0, lib/game/idleCycle.ts), so
// a pig standing about plays them out and then asks the idle picker.
//
// - kind 7, the TURN'S OPENING (0x4724DA), split on the side's kind
//   (0x4724E2..0x4724E8; `army/team-kind.md`): a human's pig clip 0x37, a
//   computer's clip 0x1C, one pass each (0x472501, 0x4725D0). Its sounds are
//   the renderer's, off the `turnBegan` event (audio/pigNoise.ts).
// - kinds 15 and 16, the turn-end speech's out-words 1 and 2 (0x472784,
//   0x4727B4), asked at the end of the pass (0x4978F5..0x49790B): 1 after a
//   praise, 2 after a commiseration (`turns/turn-end-arm.md`). Empty-handed, a
//   coin, `rand() & 1`: on the praise clip 30 for three passes (even) or 0x36
//   for one (odd); on the commiseration clip 31 for one (even) or 33 for three
//   (odd). With a model in the hand (`[pig+0x58]`) clip 27 for three passes
//   (0x4727E4, 0x4727EE). Neither arm makes a sound (0x472784..0x4727F8): the
//   remark is the sergeant's.
// - kind 5, the CELEBRATION (0x472430), asked of the winners as the battle ends
//   (lib/game/battle/celebration.ts): one of the thirteen clips from 0x29 on,
//   `rand() % 13 + 0x29` (0x472466..0x472480), with the repeat count 0xFFFF
//   (0x472471), which no wrap counts down: it loops until something else picks
//   a clip.
// - kind 14, the WHISTLE (0x472746), asked by the move-to-objective arms on
//   the pig whose turn it is once its crate or medal is made (0x4A7CCE;
//   `script/move-to-objective.md`): clip 0x50 for three passes (0x472755,
//   0x47275F), and P_WHISTL at 90 with its pitch rolled, the renderer's off the
//   `dropWhistled` event (0x472769..0x47277D).
//
// Pure, like the rest of lib/game.

import type { Pig } from './game'
import type { Roll } from './idlePick'

/** A reaction: the clip and how many passes of it (`[pig+0x364]`). */
export interface ReactClip {
  clip: number
  passes: number
}

/** Kind 7, a human's pig: clip 0x37, one pass (0x4724F4, 0x472501). */
export const OPENING_HUMAN: ReactClip = { clip: 0x37, passes: 1 }

/** Kind 7, the computer's pig: clip 0x1C, one pass (0x4725C4, 0x4725D0). */
export const OPENING_COMPUTER: ReactClip = { clip: 0x1c, passes: 1 }

/** The turn's opening, by the acting side's kind: 2, the computer, takes the
 * other arm (`cmp eax, 2` at 0x4724E5). */
export const openingReact = (computer: boolean): ReactClip => (computer ? OPENING_COMPUTER : OPENING_HUMAN)

/** The repeat count no wrap takes from: the clip loops for good
 * (`cmp eax, 0xffff` ahead of every countdown, `anim/standing-arm.md`). */
export const FOR_EVER = 0xffff

/** Kind 5's first clip and how many there are: 41..53 (0x472466..0x47247D). */
const FIRST_CELEBRATION = 0x29
const CELEBRATIONS = 13

/** Kind 5, the celebration: one draw, one of the thirteen, looped. */
export const celebration = (roll: Roll): ReactClip => ({
  clip: FIRST_CELEBRATION + (roll() % CELEBRATIONS),
  passes: FOR_EVER
})

/** Kind 14, the whistle: clip 0x50 (80), three passes (`[pig+0x36C]` = 0x50 at
 * 0x472755, `[pig+0x364]` = 3 at 0x47275F). */
export const ARRIVAL_WHISTLE: ReactClip = { clip: 0x50, passes: 3 }

/** What the turn-end speech said: the out-word 0x498310 hands back
 * (`turns/turn-end-arm.md`). */
export enum RemarkWord {
  /** Out-word 1: a praise, kind 15. */
  Praise = 1,
  /** Out-word 2: a commiseration, kind 16. */
  Commiseration = 2
}

/** Kind 15 or 16. `inHand` is a model in the pig's hand (0x472784,
 * 0x4727B4); the coin is asked only with none. */
export function remarkReact(word: RemarkWord, inHand: boolean, roll: Roll): ReactClip {
  if (inHand) return { clip: 27, passes: 3 }
  const odd = (roll() & 1) !== 0
  if (word === RemarkWord.Praise) return odd ? { clip: 0x36, passes: 1 } : { clip: 30, passes: 3 }
  return odd ? { clip: 33, passes: 3 } : { clip: 31, passes: 1 }
}

/**
 * The pig that reacts at the end of the pass: the acting one (0x4978D7), or,
 * when that one is gone — state 8 (0x4978DC) — `FirstAlive` of its side, the
 * first of its pigs in neither state 8 nor 1, off the field
 * (0x4992D8..0x4992F6). With none, nobody reacts (0x4978F1).
 */
export function remarkPig(acting: Pig, side: readonly Pig[], waiting: (pig: Pig) => boolean): Pig | null {
  if (!acting.gone) return acting
  return side.find((pig) => !pig.gone && !waiting(pig)) ?? null
}
