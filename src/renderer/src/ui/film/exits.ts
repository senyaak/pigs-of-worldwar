// WHAT ENDS A FILM EARLY, as the film screen reads it once a pass
// (`pigmap/films.md` § How a film is left; docs/facts/films.md).
//
// Two ways, besides quitting: one of the player's bound controls held,
// polled every pass with no latch (0x480870 → 0x45D700,
// `lib/game/boundControls.ts`) — the keys through the controller as
// `boundControl`, the pad's buttons read off the pad; or a key press the
// window's key-up latch counts (0x47EB54..0x47EB9E, `input/keyboard.ts`). A
// mouse button is neither: the window procedure gives the buttons to the
// default handler (0x47EE14..0x47EE29) and 0x45D700 reads only the keyboard
// and the pad.
//
// The title screen polls the same two (0x45D243, 0x45D259) and takes this
// poll too (`ui/titleScreen.ts`); the click it also takes is its own.

import { controller } from '../../input/controller'
import { bindings, boundControlKeys } from '../../input/bindings'
import { keysDown, onCountedKey } from '../../input/keyboard'
import { readButtons } from '../../input/pad'
import type { Action } from '../../input/actions'
import { boundButtonHeld, boundKeyHeld } from '../../../../lib/game/boundControls'
import type { FilmExits } from '../../../../lib/game/filmRun'

export interface ExitPoll {
  /** A run begins: a press left over from before it is not its own, and a
   * bound key already held is, as DirectInput's key state would have it. */
  arm(): void
  /** This pass's exits; a counted key is spent by reading it. */
  read(): FilmExits
  /** The run is over: a key counted from now on is nobody's. */
  disarm(): void
}

/** The exits of whatever the film screen runs, heard while `visible()`. */
export function filmExits(visible: () => boolean): ExitPoll {
  let running = false
  /** A key press the latch counted since the last pass. */
  let counted = false

  // The bound keys, rebuilt as each run starts: CONTROLLER SETUP rebinds
  // them, and the controller reads this object on every key.
  const keys: Record<string, Action> = {}
  controller.bindKeyboard(visible, keys)
  onCountedKey(() => {
    if (running) counted = true
  })

  return {
    arm() {
      controller.tookPress('boundControl')
      Object.keys(keys).forEach((code) => delete keys[code])
      Object.assign(keys, boundControlKeys())
      if (boundKeyHeld(bindings, keysDown())) controller.press('boundControl')
      counted = false
      running = true
    },
    read() {
      const exits = {
        controlHeld:
          controller.isDown('boundControl') ||
          controller.tookPress('boundControl') ||
          boundButtonHeld(bindings, readButtons()),
        keyCounted: counted
      }
      counted = false
      return exits
    },
    disarm() {
      running = false
      counted = false
    }
  }
}
