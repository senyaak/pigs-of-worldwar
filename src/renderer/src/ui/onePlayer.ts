// ONE PLAYER — NEW GAME, LOAD GAME and PROVING GROUND, the screen the main
// menu's first bar opens.
//
// **It is the same machine, and that is the exe's own answer, not a
// shortcut**: `frontend/menus.js` prints screen 14 as `kind 1`, the layout the
// main menu and OPTIONS wear, with the title at `fetext` 54 and two items at
// 55 and 56 — NEW GAME to screen 3 SELECT TEAM, LOAD GAME to screen 10 LOAD.
// So there is nothing here but the list; the furniture is `barScreen.ts`.
//
// **The third row is the owner's, not a reading**: `[play]`, 2026-11-02, and
// docs/facts/menu.md says why a later pass must not take it back out.
//
// **No entrance.** The start pairs at 0x4C09B8 (x) and 0x4C0A18 (y) are
// indexed by the record's KIND, and record 14 is kind 1, so its pair is the
// main menu's own, (0, -650) (`frontend/name-entry-motion.md`). But the arm
// that serves this family (0x421BC3, kinds 1 and 7) does not replay the
// entrance when moving from one of its screens to another — so the machine
// stays where it is and only the plates turn over. `frontend/notes.md`.

import { byId } from './dom'
import { feText, initBarScreen } from './barScreen'
import type { BarScreen } from './barScreen'
import { FrontendKind } from './particles/kinds'

/** fetext indices: the title, then the exe's two bars under it — screen 14's
 * own consecutive block, which is the ordinary case the string chain gets right. */
const TITLE_TEXT = 54
const NEW_GAME_TEXT = 55
const LOAD_GAME_TEXT = 56
/** The third bar, in the owner's word. It is written here because `fetext` has
 * no such string (`[play]`, 2026-11-02, docs/facts/menu.md). */
const PROVING_GROUND_LABEL = 'PROVING GROUND'

export type OnePlayerScreen = BarScreen

export function initOnePlayer(handlers: {
  /** NEW GAME. The original goes to SELECT TEAM; until that screen is built
   * this is what the main menu's own bar used to do. */
  onNewGame: () => void
  /** LOAD GAME — screen 10, `ui/slotScreen.ts`. The bar is lit whether or not
   * a save exists; an empty list is that screen's own state to show, the way
   * the original walks its eight slots and draws what it finds (0x42C52D). */
  onLoadGame: () => void
  /** PROVING GROUND — the remake's own map, with no campaign behind it. */
  onProvingGround: () => void
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
}): OnePlayerScreen {
  return initBarScreen({
    canvas: byId<HTMLCanvasElement>('op-screen'),
    title: () => feText(TITLE_TEXT),
    back: () => handlers.onBack,
    onEscape: handlers.onEscape,
    // Record 14 wears kind 1, the main menu's: the ambient steam crosses and
    // the sparkles glint on every screen of that kind (ui/particles/list.ts).
    kind: FrontendKind.Machine,
    bars: [
      {
        label: () => feText(NEW_GAME_TEXT),
        enabled: () => true,
        choose: handlers.onNewGame
      },
      {
        label: () => feText(LOAD_GAME_TEXT),
        enabled: () => true,
        choose: handlers.onLoadGame
      },
      {
        label: () => PROVING_GROUND_LABEL,
        enabled: () => true,
        choose: handlers.onProvingGround
      }
    ]
  })
}
