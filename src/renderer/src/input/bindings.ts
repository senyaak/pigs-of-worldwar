// The bindings in force — the exe's two globals, 0x5208D8 the keys and
// 0x5208F8 the pad (`frontend/control-bindings.md`). One copy for the app,
// set to the defaults when it starts, as the frontend's cold entry does
// (0x482340 from 0x426E3C), and written by CONTROLLER SETUP's capture
// (ui/controllerSetup.ts). The rules are `lib/game/controlBindings.ts`.

import { defaultBindings } from '../../../lib/game/controlBindings'
import type { Bindings } from '../../../lib/game/controlBindings'

export const bindings: Bindings = defaultBindings()
