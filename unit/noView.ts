// The targeting view of a bench whose hands never take 34 or 57..59: down,
// and nothing to slide (lib/game/actuator.ts, `Rig.view`).

import type { Rig } from '../src/lib/game/actuator'

export const NO_VIEW: Rig['view'] = { sight: () => null, slide: () => {}, due: () => false }
