// THE PAD IN A BATTLE — which of its buttons are held and which are pressed
// afresh, a pass at a time (`frontend/battle-input-bits.md` § What a fresh press
// is measured against).
//
// The exe has one input word a pass, a key and a button of one binding being
// the same bit (0x45D74C..0x45DB55), and a press is a bit of this pass's word
// that last pass's had not. So a button pressed while its key is down is no
// press, and one of the two let go leaves the bit up.
//
// Last pass's word is not always last pass's:
// - a battle opens with every bit of it up, so nothing held off the page
//   before is a press on the first pass (0x48F19C);
// - a turn starts with it empty, so a button held over the handover is pressed
//   afresh on the new turn's first pass (0x48FBAD);
// - the player's own word, read while the computer acts, is empty before the
//   computer's first pass, the battle's opening included (0x48F1A8, 0x490208),
//   but goes on from one computer's turn into the next (0x48FB7E).
//
// Pure: words in, words out.

import { WORDS } from './controlBindings'
import type { InputWord } from './controlBindings'

/** Every binding's bit. */
const EVERY_BIT: InputWord = (1 << WORDS) - 1
/** PAUSE's bit, word 14: with it down no wait takes the word for a key
 * (0x490CE5, 0x490FC9, 0x49108F, 0x4912EA, 0x491970, 0x491A41). */
const PAUSE_BIT: InputWord = 0x4000
/** Word 15's bit, dropped from the player's word while the computer acts
 * (0x490315..0x490325). */
const OWN_TURN_BIT: InputWord = 0x8000

/** The turn a pass is made in. */
export interface PadTurn {
  /** The battle, by its own object: another one is a battle just opened. */
  battle: object
  /** `[game+0x40C]`, the handovers so far. */
  handovers: number
  /** Whether the computer acts. */
  computer: boolean
}

/** What a pass finds. */
export interface PadPass {
  /** The bits down. */
  held: InputWord
  /** …and those of them that are a press. */
  fresh: InputWord
}

export class BattlePad {
  private last: InputWord = 0
  private turn: PadTurn | null = null

  /** One pass: `pad` is the pad's word, `keys` the bits the keys hold. */
  pass(pad: InputWord, keys: InputWord, turn: PadTurn): PadPass {
    const before = this.turn
    if (before === null || before.battle !== turn.battle) {
      // The full word is the battle's first pass alone. A machine whose own
      // turn comes later in a network game hears of the battle then, at the
      // first pass of a turn.
      this.last = turn.computer || turn.handovers > 0 ? 0 : EVERY_BIT
    }
    else if (before.handovers !== turn.handovers && !(before.computer && turn.computer)) this.last = 0
    this.turn = turn
    const fresh = pad & ~this.last
    this.last = pad | keys
    return { held: pad, fresh }
  }
}

/** Whether PAUSE is down, on a key or a button: no wait ends under it. */
export const holdsWaits = (word: InputWord): boolean => (word & PAUSE_BIT) !== 0

/**
 * Whether a held word ends a wait that ends on any key: any bit does, held or
 * fresh, and none while PAUSE is down (0x490CDB..0x490CE7, 0x490FBF..0x490FDB,
 * 0x491085..0x491091, 0x4912E0..0x4912EC, 0x491966..0x491972,
 * 0x491A37..0x491A43).
 */
export function endsWait(held: InputWord, computer: boolean): boolean {
  if (holdsWaits(held)) return false
  return (computer ? held & ~OWN_TURN_BIT : held) !== 0
}
