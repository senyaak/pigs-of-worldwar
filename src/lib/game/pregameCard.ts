// THE PREGAME CARD: a level the player asked GENERATE for opens on it, the exe's
// mode 0, before START OF GAME: PLAY THIS LEVEL / GENERATE ANOTHER on a dark
// band, the camera flying over the level behind it.
//
// `[exe]` `turns/pregame-card.md`. The battle under it is lib/game/battle/pregame.ts,
// what draws it renderer/src/ui/hud/pregameCard.ts.
//
// Pure.

import { LevelSource } from './generated/launch'
import type { GeneratedLevel } from './generated/launch'

/** The card's two items: which is lit, `[game+0x477]`, the first from the start
 * (0x48F127). */
export enum PregameItem {
  Play = 0,
  Another = 1
}

/** Whether a battle opens on the card: a level off a code or CUSTOM's rows, and
 * no network game (0x48F351..0x48F370). */
export const opensOnCard = (generated: GeneratedLevel | null, networkGame: boolean): boolean =>
  generated !== null && !networkGame

/** What the card reads of one word of a pass. A key and a pad's button of one
 * binding are one bit, and the pad's stick is the d-pad here
 * (lib/game/stick.ts). */
export interface PregameWord {
  /** LEFT and RIGHT as they stand… */
  left: boolean
  right: boolean
  /** …and which of them, and of FIRE, this pass pressed afresh. */
  freshLeft: boolean
  freshRight: boolean
  freshFire: boolean
}

/** A pass's two words: the acting side's own (`[game+0x440]`,
 * lib/game/battlePad.ts), and that of the players here who wait
 * (`[game+0x450]`, lib/game/waitingWord.ts). */
export interface PregameInput {
  acting: PregameWord
  waiting: PregameWord
}

/** A word with nothing in it: the acting side's while the computer acts, which
 * answers none of the card's bits (`parachute/cut-inputs.md` § 1). */
export const EMPTY_WORD: PregameWord = {
  left: false,
  right: false,
  freshLeft: false,
  freshRight: false,
  freshFire: false
}

/** What a pass came to. */
export interface PregamePass {
  lit: PregameItem
  /** Whether the light moved, with its click. */
  moved: boolean
  /** The item FIRE took, with a click of its own, or null. */
  taken: PregameItem | null
}

/**
 * One pass (0x490976..0x490B71). LEFT and RIGHT held together are neither; a
 * press toward the item already lit does nothing and makes no sound; and FIRE
 * takes what is lit after the move, in the same pass. The waiting players'
 * LEFT and RIGHT are read only when the acting word holds neither
 * (0x490A36..0x490A3D), and a FIRE new in either word takes the item
 * (0x490ACE..0x490AF4).
 */
export function pregamePass(lit: PregameItem, { acting, waiting }: PregameInput): PregamePass {
  const input = acting.left || acting.right ? acting : waiting
  const both = input.left && input.right
  const wanted = both
    ? lit
    : input.freshLeft
      ? PregameItem.Play
      : input.freshRight
        ? PregameItem.Another
        : lit
  return { lit: wanted, moved: wanted !== lit, taken: acting.freshFire || waiting.freshFire ? wanted : null }
}

/** `gtext`'s PLAY THIS LEVEL and GENERATE ANOTHER, and CODE:. */
export const PREGAME_TEXT = { play: 185, another: 186, code: 242 } as const

/** What stands between the two items, always white. */
export const PREGAME_SLASH = ' / '

/** The letters' grey levels: the lit item, the other one, and the code line. */
export const PREGAME_GREY = { lit: 255, dim: 128, code: 200 } as const

/**
 * Where the card stands, in the screen's own pixels up from its bottom edge,
 * the same at every Display Mode (0x45B960..0x45BB0C): the band as wide as the
 * screen, the tops of the two lines, each centred.
 */
export const PREGAME_LAYOUT = {
  band: { up: 115, height: 95 },
  choice: { up: 100 },
  code: { up: 60 }
} as const

/** The band is black at half: alpha 0x80. */
export const PREGAME_BAND_ALPHA = 0x80 / 0xff

/** The code line, or null for a level CUSTOM made, which shows none: only
 * source 1 draws it. */
export const codeShown = (generated: GeneratedLevel): GeneratedLevel['code'] | null =>
  generated.source === LevelSource.Code ? generated.code : null
