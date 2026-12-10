// The bindings in force — the exe's two globals, 0x5208D8 the keys and
// 0x5208F8 the pad (`frontend/control-bindings.md`). One copy for the app,
// set to the defaults when it starts, as the frontend's cold entry does
// (0x482340 from 0x426E3C), and written by CONTROLLER SETUP's capture
// (ui/controllerSetup.ts). The rules are `lib/game/controlBindings.ts`.

import { defaultBindings } from '../../../lib/game/controlBindings'
import type { Bindings } from '../../../lib/game/controlBindings'
import type { Action } from './actions'
import { SCAN_CODES } from './scanCodes'

export const bindings: Bindings = defaultBindings()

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
