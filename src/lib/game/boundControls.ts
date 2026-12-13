// WHETHER ONE OF THE PLAYER'S BOUND CONTROLS IS HELD — what the film's poll
// 0x480870 asks the local controller 0x45D700 (`pigmap/films.md` § How a
// film is left; `frontend/control-bindings.md` § Sixteen bindings).
//
// The sixteen key words are tested in DirectInput's key state, each giving
// its bit (0x45D74C..0x45D8EB); the pad words 4..15 each test their mask
// against the pad's buttons, any bit in common setting the bit (`test eax,
// edx`, 0x45DA47..0x45DB55). Pad words 0..3 are never read: those bits are
// the stick's, and the film's poll passes the flag 1, so the stick sets none
// (0x48089D, 0x45DA0B..0x45DA43). Any bit at all ends the film.

import type { BindingWord, Bindings, ButtonMask, ScanCode } from './controlBindings'

/** The first pad word the controller tests (0x45DA47; words 0..3 are the
 * stick's bits). */
const FIRST_PAD_WORD = 4

/** Whether a key bound to one of the sixteen words is among `down`. */
export const boundKeyHeld = (bindings: Bindings, down: ReadonlySet<ScanCode>): boolean =>
  bindings.keys.some((code) => down.has(code))

/** Whether the pad's `buttons` share a bit with one of the pad words 4..15. */
export const boundButtonHeld = (bindings: Bindings, buttons: ButtonMask): boolean =>
  bindings.pad.slice(FIRST_PAD_WORD).some((mask) => (mask & buttons) !== 0)

/** Whether binding word `word`'s bit is set: its key among `down`, or its pad
 * mask sharing a bit with `buttons` (0x45D74C..0x45D8EB, 0x45DA47..0x45DB55).
 * Only words 4..15 have a pad mask the controller tests. */
export const wordHeld = (
  bindings: Bindings,
  word: BindingWord,
  down: ReadonlySet<ScanCode>,
  buttons: ButtonMask
): boolean =>
  down.has(bindings.keys[word]) ||
  (word >= FIRST_PAD_WORD && (bindings.pad[word] & buttons) !== 0)
