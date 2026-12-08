// OPTIONS — AUDIO, CONTROLS and CREDITS, the screen the main menu's third bar
// opens.
//
// **It is the same machine, and that is the exe's own answer**:
// `frontend/fifty-two-menus.md` and `frontend/menus.js` give record 2 as
// `kind 1`, the layout the main menu and ONE PLAYER wear, with the title at
// `fetext` 17 and three items at 21, 22 and 23 — AUDIO (action 2, the VOLUME
// CONTROL overlay, record 20), CONTROLS to record 41 CONTROLLER SETUP and
// CREDITS to record 45 (`frontend/options-family.md`). So there is nothing
// here but the list; the furniture is `barScreen.ts`.
//
// **No entrance**, for the reason ONE PLAYER has none: the arm serving kinds 1
// and 7 (0x421BC3) does not replay the entrance from one of its screens to
// another, so the machine stays and only the plates turn over
// (`frontend/single-player-chain.md`, `frontend/notes.md`).
//
// **The three bars are dark** until the three screens behind them are built:
// a bar with nothing behind it is written in the font's dark shade and does
// not choose (docs/facts/menu.md).

import { byId } from './dom'
import { feText, initBarScreen } from './barScreen'
import type { BarScreen } from './barScreen'

/** fetext indices: record 2's title, then its three items — the hand-written
 * offsets 0x42F120 fixes up for screens 1 and 2 (`frontend/fifty-two-menus.md`,
 * transcribed by `frontend/menus.js`). */
const TITLE_TEXT = 17
const AUDIO_TEXT = 21
const CONTROLS_TEXT = 22
const CREDITS_TEXT = 23

export type OptionsScreen = BarScreen

export function initOptions(handlers: {
  /** Back to the main menu: ESC on a screen with no parent of its own goes
   * to record 1 (`frontend/escape-and-pause.md`, 0x47ECC0). */
  onBack: () => void
}): OptionsScreen {
  return initBarScreen({
    canvas: byId<HTMLCanvasElement>('options-screen'),
    title: () => feText(TITLE_TEXT),
    onBack: handlers.onBack,
    // Kind 1, so the ambient steam crosses it (ui/particles/list.ts).
    ambientSteam: true,
    bars: [
      { label: () => feText(AUDIO_TEXT), enabled: () => false },
      { label: () => feText(CONTROLS_TEXT), enabled: () => false },
      { label: () => feText(CREDITS_TEXT), enabled: () => false }
    ]
  })
}
