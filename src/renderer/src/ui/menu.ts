// The main menu — MAIN MENU over ONE PLAYER, MULTI-PLAYER, OPTIONS and QUIT
// APPLICATION, which is the screen the original opens on.
//
// It is four bars on the frontend's machine and nothing else: the backdrop,
// the cogs, the entrance and the flip all live in `barScreen.ts`, because
// MULTI-PLAYER is the same furniture. What is left here is the list.
//
// OPTIONS opens record 2 (`ui/options.ts`). QUIT APPLICATION and ESC both
// ask REALLY QUIT APP? first (`ui/confirmBox.ts`).

import { byId } from './dom'
import { MENU_TEXT, feText, initBarScreen } from './barScreen'
import type { BarScreen } from './barScreen'
import { FrontendKind } from './particles/kinds'

export { SCREEN } from './barScreen'

/** fetext indices: the title, then the four bars under it. Note the game
 * carries the four labels TWICE — 9..12 for the pad's own screen and 13..16
 * for this one, whose fourth is QUIT APPLICATION rather than CONTROLS. */
const TITLE_TEXT = 8
const ITEM_TEXT = [13, 14, 15, 16]

export type Menu = BarScreen

export function initMenu(handlers: {
  onNewGame: () => void
  onMultiPlayer: () => void
  /** OPTIONS — record 2, the item's action 1 to screen 2
   * (`frontend/fifty-two-menus.md`). */
  onOptions: () => void
  /** REALLY QUIT APP? — record 43, which QUIT APPLICATION opens (its action 1
   * to screen 43) and so does ESC here (0x47ECFC, `frontend/confirm-box.md`). */
  onQuit: () => void
  /** BACKSPACE: where the back routine goes, or null with no record behind the
   * menu (lib/game/backLinks.ts). */
  back: () => (() => void) | null
  onAssets: () => void
}): Menu {
  return initBarScreen({
    canvas: byId<HTMLCanvasElement>('menu-screen'),
    title: () => feText(TITLE_TEXT),
    onAssets: handlers.onAssets,
    back: handlers.back,
    onEscape: handlers.onQuit,
    // This screen's rows are staggered, and only this one: the two numbers
    // are read off its own draw arm (exe 0x41bf6c) and no other arm has been.
    stagger: true,
    // And its WORDS have boxes of their own, out of the exe's `.data` — the
    // words do not follow the stagger the plates carry.
    text: MENU_TEXT,
    // The menu comes DOWN, from 650 of the frontend's own units above its
    // resting place — kind 1's y in the exe's start pairs, 0x4C0A18
    // (`ui/drive.ts`).
    entersFrom: -650,
    // Kind 1: a cloud of steam crosses it now and then, and its brasswork
    // glints (ui/particles/list.ts).
    kind: FrontendKind.Machine,
    bars: [
      {
        label: () => feText(ITEM_TEXT[0]),
        enabled: () => true,
        choose: handlers.onNewGame
      },
      {
        label: () => feText(ITEM_TEXT[1]),
        enabled: () => true,
        choose: handlers.onMultiPlayer
      },
      {
        label: () => feText(ITEM_TEXT[2]),
        enabled: () => true,
        choose: handlers.onOptions
      },
      {
        label: () => feText(ITEM_TEXT[3]),
        enabled: () => true,
        choose: handlers.onQuit
      }
    ]
  })
}
