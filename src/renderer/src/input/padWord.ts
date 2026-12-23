// THE PAD'S PART OF THE INPUT WORD, one read of the device: the stick's two
// bytes, its d-pad bits where the caller's pass has them, and the buttons
// through the pad words the caller's controller holds (0x45D920..0x45DB55,
// `frontend/control-bindings.md`). The menus' poll and the battle's both make
// it, each with its own words.

import { padBits } from '../../../lib/game/controlBindings'
import type { ButtonMask, InputWord } from '../../../lib/game/controlBindings'
import { STILL_STICK, readStick } from '../../../lib/game/stick'
import type { StickBytes } from '../../../lib/game/stick'
import { readButtons, readPad } from './pad'

export interface PadWord {
  /** The stick's bytes, X and Y. */
  bytes: StickBytes
  /** The bits down: 0 with no pad, or one that does not answer (0x45D926,
   * 0x45D94D). */
  word: InputWord
}

/** Read the pad through `words`; `dpad` is whether the stick is the walk keys
 * too this pass (0x45DA0B). */
export function readPadWord(words: readonly ButtonMask[], dpad: boolean): PadWord {
  const pad = readPad()
  if (pad === null) return { bytes: STILL_STICK, word: 0 }
  const { bytes, bits } = readStick(pad.x, pad.y, dpad)
  return { bytes, word: bits | padBits(words, readButtons()) }
}
