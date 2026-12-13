// HOW A PAGE AFTER A SKIRMISH OR A DEATH MATCH IS CLOSED, and where each way
// out leads (`debrief/close-keys.md` in the disasm repo).
//
// Two routines write the same two globals, the page open `[game+0x479]` and
// the key that closed it `[0x52098C]`, which each page starts at −1:
//
// - the window procedure's key-down arm, on SPACE, ESC and BACKSPACE by their
//   key codes, whatever the player bound (0x47ED88..0x47EE11): SPACE and ESC
//   close the page and store themselves, BACKSPACE stores 8 and leaves it
//   open;
// - the controls poll once a frame, after the messages are pumped (0x485230):
//   FIRE // SELECT held (word 5, bit 0x20) closes it as SPACE; else ACTION
//   held (word 4, bit 0x10) closes it as ESC — unless 8 is already stored
//   (0x485295). What is HELD, not a press.
//
// So BACKSPACE, the default ACTION key, does nothing: its key-down stores 8
// before the poll looks, and from then on the pad's ACTION is refused too.
//
// Both multi-side pages then return 0 for ESC off the network and 2 for
// anything else (0x4845AB..0x4845D9, 0x4851FF..0x48522D); the level runner
// plays the same level again on 0 and goes to the level select on 2
// (0x47E70E). Either way the wrapper rolls every team back
// (0x482B95..0x482BF0).
//
// Pure: the page's state in, the next state out.

import type { BindingWord } from './controlBindings'

/** The key codes the page stores, and −1 for none yet. */
export enum PageKey {
  None = -1,
  Backspace = 0x08,
  Escape = 0x1b,
  Space = 0x20
}

/** FIRE // SELECT and ACTION, the two words the poll reads (bits 0x20 and
 * 0x10; `frontend/control-bindings.md`). */
export const FIRE_WORD: BindingWord = 5
export const ACTION_WORD: BindingWord = 4

export interface PageState {
  open: boolean
  key: PageKey
}

/** A page as it opens (0x483D24, 0x483D32; 0x484F8D, 0x484FB0). */
export const openPage = (): PageState => ({ open: true, key: PageKey.None })

/** A key-down the window procedure tests (0x47ED88..0x47EE11). */
export function keyDown(page: PageState, key: PageKey): PageState {
  if (!page.open) return page
  if (key === PageKey.Space || key === PageKey.Escape) return { open: false, key }
  if (key === PageKey.Backspace) return { open: true, key }
  return page
}

/** The controls poll, once a frame (0x485230..0x4852B7). */
export function pollControls(page: PageState, fire: boolean, action: boolean): PageState {
  if (!page.open) return page
  if (fire) return { open: false, key: PageKey.Space }
  if (action && page.key !== PageKey.Backspace) return { open: false, key: PageKey.Escape }
  return page
}

/** Where a closed multi-side page leads: the level runner's 0 and 2. */
export enum PageExit {
  /** The same level again, from the teams as they were (0x47E981..0x47E990). */
  Replay = 0,
  /** The level select, the frontend's entry mode 2 (0x47E82C..0x47E82E). */
  LevelSelect = 2
}

/** 0 for ESC off the network, else 2 (0x4845AB..0x4845D9, 0x4851FF..0x48522D). */
export const pageExit = (key: PageKey, network: boolean): PageExit =>
  key === PageKey.Escape && !network ? PageExit.Replay : PageExit.LevelSelect
