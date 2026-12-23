// THE PAD'S WAY INTO THE MENUS: one poll a front-end frame, for every screen of
// the front end at once (`frontend/pad-menu-poll.md`, 0x418350; the rule is
// `lib/game/menuPad.ts`).
//
// A press goes to the controller as the action a key gives, so no screen reads
// the pad itself; RETURN's is one more, with the click the pad's select never
// makes (./returnKey.ts). The locks the keys have — the lobby's typing, the
// address entry — sit where the keys are bound, and the pad passes them: the
// exe's own defect (docs/facts/exe-fixes.md).
//
// The poll runs while a front-end record is up and nowhere else: the pages
// between the menus and a battle, the films and the battle are outside the
// loop that makes it (0x427380).

import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { MenuPad, MenuPress } from '../../../lib/game/menuPad'
import type { MenuPadScreen } from '../../../lib/game/menuPad'
import type { Action } from './actions'
import { bindings } from './bindings'
import { readPadWord } from './padWord'

const TICK_MS = FRAME_SECONDS * 1000

const ACTIONS: Readonly<Record<Exclude<MenuPress, MenuPress.Capture>, Action>> = {
  [MenuPress.Select]: 'menuSelect',
  [MenuPress.Back]: 'menuBack',
  [MenuPress.Up]: 'menuUp',
  [MenuPress.Down]: 'menuDown',
  [MenuPress.Left]: 'menuLeft',
  [MenuPress.Right]: 'menuRight'
}

export interface MenuPadHost {
  screen(): MenuPadScreen
  /** Whether the front end's loop stands still: NETWORK: GAMES' search holds it
   * (0x4605F9), so no poll is made until it ends. */
  held(): boolean
  /** CONTROLLER SETUP's armed capture reads the devices (0x41838B). */
  capture(): void
  /** A press, as the action a key of the menus gives. */
  press(action: Action): void
}

export interface MenuPadPoll {
  /** Whether a front-end record is up from now on. */
  run(on: boolean): void
  /** One front-end frame's poll. */
  pass(): void
}

export function createMenuPad(host: MenuPadHost): MenuPadPoll {
  const pad = new MenuPad()
  let frame = 0
  let ticked = 0

  const pass = (): void => {
    if (host.held()) return
    // The stick is the d-pad (the poll's flag 0), and the buttons go through the
    // front end's own words (`Bindings['frontEndPad']`).
    const press = pad.poll(readPadWord(bindings.frontEndPad, true).word, host.screen())
    if (press === null) return
    if (press === MenuPress.Capture) host.capture()
    else host.press(ACTIONS[press])
  }

  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick)
    const due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    // One poll however many frames are due: the pad reads the same for all.
    pass()
  }

  return {
    pass,
    run(on) {
      if (on && frame === 0) {
        ticked = performance.now()
        frame = requestAnimationFrame(tick)
      }
      if (!on && frame !== 0) {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
  }
}
