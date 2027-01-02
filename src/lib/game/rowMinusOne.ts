// THE ROW AHEAD OF THE TABLE: what a stage builds when its child was given the slot of the
// very effect whose stage it is.
//
// `[exe]` A stage's spawner reads its gate, and a burst its count and a ring its lift, off
// the parent's row; then it takes a slot for the child; then it reads the rest through the
// slot of the parent (`effects/self-destroy.md` § The child reads row −1, in the disasm
// repo, with `self-destroy.py`). When a full pool has just given the child that slot, the
// one in it is the child, whose row is the −1 every Init writes (0x4881DC). Nothing tests
// for that, so the parameters come from the 143 bytes ahead of the first row, at 0x4D6159:
// the sky models' file names, and the pool's own counters. An original defect, built as it
// is (docs/facts/exe-fixes.md).
//
// Which numbers they come to depends on which of the row's twelve stages it is, and a row's
// lists do not say: `stageLetters` does (`effects/rows.md`, § 5 of the script).
//
// Pure: numbers.

import type { CloudStage } from './cloud'
import type { BurstStage, HitEffect, RingStage } from './effects'
import type { JetStage } from './smokeJets'

export enum StageLetter {
  A = 'A',
  B = 'B',
  D = 'D',
  F = 'F',
  G = 'G',
  H = 'H',
  I = 'I',
  J = 'J',
  K = 'K',
  L = 'L'
}

export type CloudLetter = StageLetter.A | StageLetter.B
export type RingLetter = StageLetter.F | StageLetter.G | StageLetter.H
export type BurstLetter = StageLetter.I | StageLetter.J | StageLetter.K | StageLetter.L

interface RowLetters {
  clouds: CloudLetter[]
  rings: RingLetter[]
  bursts: BurstLetter[]
}

const { A, B, F, G, H, I, J, K, L } = StageLetter

const row = (clouds: CloudLetter[], rings: RingLetter[], bursts: BurstLetter[]): RowLetters => ({ clouds, rings, bursts })

/** The stages of each row the remake throws, in the order its lists have them
 * (lib/game/effects.ts). */
const ROWS: ReadonlyMap<HitEffect['kind'], RowLetters> = new Map([
  [0, row([B, A], [], [I, J, K])],
  [1, row([A], [], [I, K])],
  [2, row([A], [F, G, H], [K])],
  [3, row([], [], [I, J, K, L])],
  [4, row([], [F], [K, L])],
  [5, row([], [F], [])],
  [6, row([], [], [I, K])],
  [7, row([A, B], [], [K, L])],
  [8, row([B], [F, G], [K, L])],
  [9, row([], [F, G, H], [K])],
  [10, row([], [F, G], [])],
  [11, row([], [F, G], [])],
  [12, row([], [F, G, H], [])],
  [13, row([], [G, F, H], [I, K, L])],
  [14, row([A], [F], [I, K])],
  [15, row([A], [F, G, H], [I, J, K])],
  [16, row([], [], [I, K])],
  [17, row([], [F], [])],
  [18, row([], [F, G, H], [])]
])

const NONE = row([], [], [])

/** The letters of a row's stages, each list beside its own of `HitEffect`. */
export const stageLetters = (kind: HitEffect['kind']): Readonly<RowLetters> => {
  const letters = ROWS.get(kind)
  if (letters !== undefined) return letters
  if (kind >= 0) throw new Error(`rowMinusOne: row ${kind} has no letters`)
  return NONE
}

/** A cloud's: over a thousand huge squares thrown apart in a pale green, or four hundred
 * and sixty on one spot in a dark red. */
export const CLOUDS: Readonly<Record<CloudLetter, Omit<CloudStage, 'at'>>> = {
  [A]: { count: 1140, colour: [21, 31, 19], up: 117, out: 110, gravity: 114, size: 105 },
  [B]: { count: 460, colour: [16, 4, 4], up: 0, out: 0, gravity: 0, size: 99 }
}

/** A jet's: thrown five times as fast, its head some thirty times as wide or more. */
export const JET: Omit<JetStage, 'at' | 'count'> = {
  up: 1010,
  out: 1150,
  gravity: 101,
  colour: [21, 21, 14],
  size: 109,
  roll: 97
}

/** A ring's. F and G are gone in the step they are made in; H never ages, and stands for
 * the hundred steps of its particle. */
export const RINGS: Readonly<Record<RingLetter, Omit<RingStage, 'at' | 'lift'>>> = {
  [F]: { radius: 228, growth: 575, drift: 92, width: 230, spread: 117, step: 110, colour: [17, 26, 14] },
  [G]: { radius: 198, growth: 520, drift: 97, width: 228, spread: 115, step: 92, colour: [18, 16, 9] },
  [H]: { radius: 92, growth: 545, drift: 97, width: 200, spread: 0, step: 0, colour: [3, 6, 8] }
}

/** What a burst's puffs do, how big and how brightly: only I's are not black, and those are
 * gone within the parent's own update. A K's or an L's colour is read there too, and drawn
 * at no brightness is never seen, so it is not carried. */
export type BurstMinusOne = Omit<BurstStage, 'at' | 'count' | 'colour'>

export const BURSTS: Readonly<Record<BurstLetter, BurstMinusOne>> = {
  // The setter takes the jitter as a byte, 520 as 8 (0x486B90), and the pass the gravity as
  // a signed one, 194, 218 and 128 as −62, −38 and −128 (0x48A743).
  [I]: { up: 0, out: 990, jitter: 8, gravity: -62, step: 114, size: 115, growth: 92, brightness: 110 },
  [J]: { up: 1160, out: 490, jitter: 230, gravity: -38, step: 97, size: 100, growth: 0, brightness: 0 },
  [K]: { up: 0, out: 0, jitter: 0, gravity: -128, step: 17, size: 0, growth: 0, brightness: 0 },
  [L]: { up: 1000, out: 0, jitter: 0, gravity: 0, step: 100, size: 0, growth: 0, brightness: 0 }
}
