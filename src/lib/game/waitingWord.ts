// THE WAITING PLAYERS' WORD, `[game+0x450]`: what the players at this machine who
// are not to act hold, a pass at a time (`frontend/battle-input-bits.md` § What a
// fresh press is measured against). It stands beside the acting side's own
// (lib/game/battlePad.ts), and has a last pass's of its own.
//
// It gathers two things (0x490208..0x490491): while the computer acts, the word of
// the machine's player, under the pause as well; and, but for the pause, the
// word of every other player here, whoever acts. The players of one machine
// share its keys and its pad (0x485CA7..0x485CFE), so each is the same word.
//
// Asked under the pregame card (input/battleInput.ts). `[gap]` The rest of a
// battle, the canopy cut among it, does not read it yet:
// senyaak/pigs-of-worldwar#1689.
//
// Pure: a word in, a word out.

import type { InputWord } from './controlBindings'
import type { PadPass } from './battlePad'

/** The machine's player's word but for word 15's bit (0x490315..0x490325). */
const NOT_OWN_TURN: InputWord = 0x7fff
/** …and every other player's but for that and PAUSE's (0x49047F). */
const BELOW_PAUSE: InputWord = 0x3fff

/** The pass it is gathered on. */
export interface WaitingTurn {
  /** The battle, by its own object: another one is a battle just opened. */
  battle: object
  /** Whether the computer acts. */
  computer: boolean
  /** Whether a player at this machine waits while another acts. */
  othersWait: boolean
  /** Whether the pause stands (`[game+0x510]` = 8). */
  paused: boolean
}

export class WaitingWord {
  private word: InputWord = 0
  private battle: object | null = null

  /** One pass: `down` is what this machine's keys and pad hold. */
  pass(down: InputWord, turn: WaitingTurn): PadPass {
    // The constructor's 0 (0x48F1A8): what is held off the page before is a press.
    const last = this.battle === turn.battle ? this.word : 0
    this.battle = turn.battle
    let held: InputWord = turn.computer ? down & NOT_OWN_TURN : 0
    if (turn.othersWait && !turn.paused) held |= down & BELOW_PAUSE
    this.word = held
    return { held, fresh: held & ~last }
  }
}
