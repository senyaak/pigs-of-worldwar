// THE STRENGTH STRIP: the tall bar's strip of each side's health, and in a death
// match the score lines beside it (`turns/strength-strip.md` in the disasm repo,
// 0x45EC50, 0x45EFB0, 0x45F700).
//
// What the player sees:
//
// - never on the training ground and never at a battle's start; at the first
//   turn after every side has had one turn, and at the first turn of every
//   round after that, the bar drops in tall with no words on it;
// - across it a strip 240 long and 16 high, one slice per side in turn order,
//   each in its side's colour, as long as that side's share of the health on
//   the field;
// - the first strip shows the health as it is; after that a side that lost
//   health starts at its old share and shrinks a point a frame to the new one,
//   and health gained between two strips never shows;
// - it stays down 4 seconds and makes no sound;
// - in a death match it comes down at every death too, and while it is drawn
//   the top left lists every team, `NAME : score`, highest first, 24 apart.
//
// Pure: the bar's renderer draws what these answer (ui/briefingBar/strip.ts).

import type { Emit } from './events'
import type { Game, Pig } from './game'

/** The strip's length: the float at 0x4BC9A4, 240.0 (0x45F09B). */
export const STRIP_WIDTH = 240

/** Each of its two rows is 8 high (0x45F0E0), the second 8 under the first
 * (0x45F152). */
export const STRIP_ROW = 8

/** The bar's own copy of a side's health before its first strip: the
 * constructor's −1 (0x45E5F8..0x45E613). */
export const NOT_SHOWN = -1

/** How long the strip stays down: 400 hundredths of the battle clock, the
 * message's dwell `msg[+0x10C]` (0x45EC95, 0x45E776..0x45E783). */
export const STRIP_DWELL_SECONDS = 4

/** The second colour of the strip's lower row, 0xFF807810 (0x45F15F). */
export const STRIP_UNDER: readonly [number, number, number] = [0x80, 0x78, 0x10]

/** What row 1's second colour takes off each channel, 0x46 (0x45F11C,
 * 0x45F124, 0x45F134). */
const SHADE_OFF = 0x46

/**
 * A side's health on the field, `[side+0xE4]` as 0x4991A0 sums it: the health
 * of its pigs not in state 1, a pig waiting off the field adding nothing, and a
 * dying one adding what the blow left, under zero included
 * (0x4991B9..0x4991CE; `turns/win-or-lose.md`).
 */
export const strengthOf = (pigs: readonly Pig[], waiting: (pig: Pig) => boolean): number =>
  pigs.filter((pig) => !waiting(pig)).reduce((sum, pig) => sum + pig.health, 0)

/** Queue the strip on the bar, 0x45EC50: on the training ground it refuses
 * (`[0x5207A8]`, 0x45EC50..0x45EC6B), anywhere else it is never refused
 * (0x45EBA0..0x45EBA2). */
export const queueStrip = (training: boolean, emit: Emit): void => {
  if (!training) emit({ kind: 'strengthStrip' })
}

/** That health in whole points, `[side+0xE4] >> 7` (0x45F014, 0x45F07F). */
const pointsOf = (strength: number): number => Math.floor(strength)

/** One slice of the strip: which side, where from the strip's left end, and
 * how wide it is drawn. */
export interface StripSlice {
  side: number
  x: number
  width: number
}

/**
 * **ONE DRAWN FRAME OF THE STRIP**, 0x45EFB0 whole. `shown` is the bar's copy
 * of each side's health, `[bar+0x8FC + 4k]`, which this moves; `strengths` is
 * each side's `[side+0xE4]` now, in the side list's order.
 *
 * - A copy at −1 takes the side's health as it is (0x45F009..0x45F017).
 * - The total is the copies' sum before this frame's drop (0x45F01E).
 * - A side whose copy is 0 has no slice (0x45F05D..0x45F060).
 * - A slice is `trunc(copy / total · 240)` long (0x45F095..0x45F0A6), the list's
 *   last side taking whatever is left of the 240 (0x45F087..0x45F093); every
 *   slice but the list's last is drawn a pixel short of its length
 *   (0x45F0BD..0x45F0D8), and the next starts at its full length (0x45F17A).
 * - A copy above the side's health drops by ONE (0x45F0A8..0x45F0B3). Nothing
 *   raises it: health gained never shows (`docs/facts/exe-fixes.md`).
 */
export const stripFrame = (shown: number[], strengths: readonly number[]): StripSlice[] => {
  for (let side = 0; side < strengths.length; side++) {
    if (shown[side] === undefined || shown[side] === NOT_SHOWN) shown[side] = pointsOf(strengths[side])
  }
  const total = strengths.reduce((sum, _, side) => sum + shown[side], 0)
  const slices: StripSlice[] = []
  let x = 0
  for (let side = 0; side < strengths.length; side++) {
    const copy = shown[side]
    if (copy === 0) continue
    const last = side === strengths.length - 1
    const length = last ? STRIP_WIDTH - x : Math.trunc((copy * STRIP_WIDTH) / total)
    if (copy > pointsOf(strengths[side])) shown[side] = copy - 1
    slices.push({ side, x, width: last ? length : length - 1 })
    x += length
  }
  return slices
}

/**
 * Row 1's second colour: each channel of the side's less 0x46, with no floor,
 * put together by shifting and OR-ing into one ARGB word with alpha 0xFF
 * (0x45F114..0x45F143). A channel that goes under zero fills every bit above
 * it with its sign: Lard's green takes its red to 0xFF, a pale peach
 * (`docs/facts/exe-fixes.md`).
 */
export const stripShade = ([red, green, blue]: readonly [number, number, number]): [number, number, number] => {
  const word = (0xff000000 | ((red - SHADE_OFF) << 16) | ((green - SHADE_OFF) << 8) | (blue - SHADE_OFF)) >>> 0
  return [(word >>> 16) & 0xff, (word >>> 8) & 0xff, word & 0xff]
}

/** Where the death match's score lines stand: x 10, y 10 for the first and 24
 * down for each rank after it (0x45F7D9..0x45F7F3). */
export const SCORE_LINES = { x: 10, top: 10, step: 24 }

/**
 * Each side's rank among the score lines, by selection: the strictly highest
 * score left takes the next rank, so on a tie the side earlier in the list
 * ranks first (0x45F730..0x45F766).
 */
export const scoreRanks = (scores: readonly number[]): number[] => {
  const ranks: number[] = new Array<number>(scores.length).fill(0)
  scores
    .map((score, side) => ({ score, side }))
    .sort((a, b) => b.score - a.score || a.side - b.side)
    .forEach(({ side }, rank) => {
      ranks[side] = rank
    })
  return ranks
}

/** One score line, `"%u : %d"` with the team's name and its score
 * (0x4D01D4, 0x45F785..0x45F797). */
export const scoreLine = (name: string, score: number): string => `${name} : ${score}`

/**
 * **THE ONCE-A-ROUND LATCH**, `[game+0x420]` (`turns/sudden-death.md` § When it
 * strikes). The game's constructor sets it (0x48F14F), so a battle's start has
 * no strip; `NextPlayer` clears it when the handover count divides by the
 * number of sides (0x4965F9..0x496613); the turn's top sets it again and queues
 * the strip when it was clear (0x497304..0x497324).
 */
export interface RoundLatch {
  /** `NextPlayer` has counted a handover. */
  handedOver(handovers: Game['handovers'], sides: number): void
  /** The turn's top: whether this is a round's first turn, the strip's. */
  turnStarted(): boolean
}

export const createRoundLatch = (): RoundLatch => {
  let set = true
  return {
    handedOver(handovers, sides) {
      if (handovers % sides === 0) set = false
    },
    turnStarted() {
      if (set) return false
      set = true
      return true
    }
  }
}
