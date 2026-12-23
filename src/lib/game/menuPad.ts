// THE PAD IN THE MENUS — what a joystick's word does to the front end, once a
// front-end frame (`frontend/pad-menu-poll.md`, 0x418350).
//
// - The word is the pad's alone: the stick as the d-pad (`stick.ts`) and the
//   buttons through the pad words in force (`controlBindings.ts`, `padBits`).
//   The keyboard's keys reach the menus by a route of their own.
// - A poll acts only when the poll before read 0 (0x418376). So a press acts
//   once however long it is held, and ANYTHING held holds off the next one: a
//   button the menus have no use for, or a stick off centre. A stick that rests
//   past its dead zone leaves the pad dead in every menu, the exe's own defect
//   (docs/facts/exe-fixes.md).
// - One press is one act, the first of SELECT, BACK, up, down, left and right
//   the word has (0x418394..0x4183EF). There is no ESC among them, and a SELECT
//   is the select alone: the click after it is RETURN's (0x47EC51..0x47EC5D),
//   and belongs on the key's route.
//
// Pure: a word in, an act out.

import type { InputWord } from './controlBindings'
import { PadBit } from './stick'

/** ACTION // CANCEL's bit, word 4: the menus' BACK (0x4183B7). */
const BACK_BIT = 0x10
/** FIRE // SELECT's bit, word 5: the menus' SELECT (0x418394). */
const SELECT_BIT = 0x20

/** What a poll does. */
export enum MenuPress {
  /** The armed capture of CONTROLLER SETUP reads the pad and the keys
   * (0x418381); no menu sees the press. */
  Capture,
  Select,
  Back,
  Up,
  Down,
  Left,
  Right
}

/** The front end as a poll finds it. */
export interface MenuPadScreen {
  /** Whether CONTROLLER SETUP's capture is armed (`[0x51AC50]`). */
  capturing: boolean
  /** Whether the record up is CONTROLLER SETUP, the one that gives the pad no
   * SELECT (kind 15, 0x41839E). */
  controllerSetup: boolean
}

/** The bits that act, in the order they are tested. */
const ORDER: readonly (readonly [InputWord, MenuPress])[] = [
  [SELECT_BIT, MenuPress.Select],
  [BACK_BIT, MenuPress.Back],
  [PadBit.Up, MenuPress.Up],
  [PadBit.Down, MenuPress.Down],
  [PadBit.Left, MenuPress.Left],
  [PadBit.Right, MenuPress.Right]
]

export class MenuPad {
  /** The poll before's word, `[0x4E0A1C]`. Nothing clears it, so the first
   * poll of a visit to the front end is held against the last of the visit
   * before. */
  private last: InputWord = 0

  /** One poll: what `word` does on the screen up, or null for nothing. */
  poll(word: InputWord, screen: MenuPadScreen): MenuPress | null {
    const before = this.last
    this.last = word
    if (before !== 0) return null
    if (screen.capturing) return MenuPress.Capture
    for (const [bit, press] of ORDER) {
      if ((word & bit) === 0) continue
      if (press === MenuPress.Select && screen.controllerSetup) continue
      return press
    }
    return null
  }
}
