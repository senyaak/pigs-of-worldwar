// The box a spec's stand-in dummy is caught by when its own is not on trial: a
// pig's, 160 × 320 × 160, centred on the dummy and never turned
// (`movement/collision-box.md`, 0x466F19).

import type { Oriented } from '../src/lib/game/orientedBox'
import { PIG_HALF } from '../src/lib/game/pigBox'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED } from '../src/lib/game/projectileBody'

export const standInBox = (at: Point): Oriented => ({ centre: at, axes: UNTURNED, half: PIG_HALF })
