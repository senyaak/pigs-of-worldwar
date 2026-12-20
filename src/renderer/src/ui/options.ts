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
// **AUDIO opens VOLUME CONTROL OVER this screen** — action 2, the overlay
// link: the machine stays, dims and is pulled up while the panel rises
// (ui/volumeControl.ts). **CONTROLS goes to CONTROLLER SETUP**, record 41,
// and **CREDITS to CREDITS**, record 45 — both action 1, a plain navigation
// (ui/controllerSetup.ts, ui/credits.ts).

import { byId } from './dom'
import { feText, initBarScreen } from './barScreen'
import type { BarScreen } from './barScreen'
import { initVolumeControl } from './volumeControl'
import type { VolumeControl } from './volumeControl'
import { FrontendKind } from './particles/kinds'

/** fetext indices: record 2's title, then its three items — the hand-written
 * offsets 0x42F120 fixes up for screens 1 and 2 (`frontend/fifty-two-menus.md`,
 * transcribed by `frontend/menus.js`). */
const TITLE_TEXT = 17
const AUDIO_TEXT = 21
const CONTROLS_TEXT = 22
const CREDITS_TEXT = 23

export type OptionsScreen = BarScreen & {
  /** The overlay AUDIO opens, for the console and the specs. */
  volume: VolumeControl
}

export function initOptions(handlers: {
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC: the main menu, as on any record with nothing standing over its
   * parent (`frontend/escape-and-pause.md`, 0x47ED5F). */
  onEscape: () => void
  /** CONTROLS — record 41, CONTROLLER SETUP (ui/controllerSetup.ts). */
  onControls: () => void
  /** CREDITS — record 45 (ui/credits.ts). */
  onCredits: () => void
}): OptionsScreen {
  const canvas = byId<HTMLCanvasElement>('options-screen')
  const volume = initVolumeControl(canvas)
  const screen = initBarScreen({
    canvas,
    title: () => feText(TITLE_TEXT),
    back: () => handlers.onBack,
    onEscape: handlers.onEscape,
    // Kind 1, so the ambient steam crosses it and it glints (ui/particles/list.ts).
    kind: FrontendKind.Machine,
    bars: [
      { label: () => feText(AUDIO_TEXT), enabled: () => true, choose: () => volume.open() },
      { label: () => feText(CONTROLS_TEXT), enabled: () => true, choose: handlers.onControls },
      { label: () => feText(CREDITS_TEXT), enabled: () => true, choose: handlers.onCredits }
    ],
    overlay: volume
  })
  return { ...screen, volume }
}
