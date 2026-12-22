// The bindings in force — the exe's two globals, 0x5208D8 the keys and
// 0x5208F8 the pad (`frontend/control-bindings.md`). One copy for the app,
// set to the defaults when it starts, as the frontend's cold entry does
// (0x482340 from 0x426E3C), and written by CONTROLLER SETUP's capture
// (ui/controllerSetup.ts). The rules are `lib/game/controlBindings.ts`.

import { WORDS, defaultBindings } from '../../../lib/game/controlBindings'
import type { BindingWord, Bindings } from '../../../lib/game/controlBindings'
import type { Action } from './actions'
import { SCAN_CODES } from './scanCodes'

export const bindings: Bindings = defaultBindings()

/**
 * What each of the sixteen words is to a battle, by word: the twelve with a
 * row on CONTROLLER SETUP do what the row says, and of the other four word 12
 * is a second AIM // LOOK and 9, 13 and 15 only end the waits any key ends
 * (`frontend/control-bindings.md` § Sixteen bindings,
 * `frontend/battle-input-bits.md` § What the player sees). A key and a pad's
 * button of one word are the same bit, so whatever reads the pad's masks
 * reads them against this table too.
 */
export const WORD_ACTIONS: readonly Action[] = [
  'walkForward',
  'walkBack',
  'turnLeft',
  'turnRight',
  'action',
  'fire',
  'jump',
  'skills',
  'aimMode',
  'idle',
  'aimDown',
  'aimUp',
  'aimMode',
  'idle',
  'pause',
  'idleOwnTurn'
]

/** Every word, in the order the controller tests them (0x45D74C..0x45D8EB). */
const EVERY_WORD: readonly BindingWord[] = Array.from({ length: WORDS }, (_, word) => word)

/** The network battle's chat key, PAGE UP: a key of its own that no binding
 * moves, read besides whatever word holds it (0xC9, 0x45D8F2..0x45D918). */
const CHAT_KEY = 0xc9

/**
 * What a key is to the battle: the action of every word that holds it in the
 * bindings in force (`[0x5208D8]`, copied to the battle's side,
 * 0x485CB9..0x485CFE; `frontend/control-bindings.md`). Asked of each key as
 * it comes, so a key rebound on CONTROLLER SETUP is answered from then on and
 * the key it replaced is not.
 */
export function battleKeys(event: Pick<KeyboardEvent, 'code'>): readonly Action[] {
  const scan = SCAN_CODES.get(event.code)
  if (scan === undefined) return []
  const words = EVERY_WORD.filter((word) => bindings.keys[word] === scan).map((word) => WORD_ACTIONS[word])
  return scan === CHAT_KEY ? [...words, 'chatLine'] : words
}

/**
 * ANY KEY AT ALL, as `menuSelect`: the pages between the menus and a battle
 * — the map before a mission, the briefing, the newspaper, the load screen's
 * pig — are left on a bound control held (0x480870) or on the key latch
 * `[0x520840]`, which every key-down raises while no menu is up
 * (0x47EBAD, 0x47ED8B; `pigmap/films.md`). A key pressed with ALT is the
 * system's and not a WM_KEYDOWN: ALT+F4 closes the window and turns no page.
 */
export function anyKey(event: Pick<KeyboardEvent, 'altKey'>): readonly Action[] {
  return event.altKey ? [] : ['menuSelect']
}

/**
 * The browser's keys that are bound to one of the sixteen words now, each
 * as `boundControl` — the map a film reads its keys through
 * (`lib/game/boundControls.ts`). Asked afresh each time, since CONTROLLER
 * SETUP rebinds them.
 */
export function boundControlKeys(): Record<string, Action> {
  const keys: Record<string, Action> = {}
  for (const [code, scan] of SCAN_CODES) {
    if (bindings.keys.includes(scan)) keys[code] = 'boundControl'
  }
  return keys
}
