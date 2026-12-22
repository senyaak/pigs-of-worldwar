// The two things of a mine's world most specs have no use for: a side on turn,
// whose sight stamps the tiles round it, and the lobs an anti-personnel mine's
// shells go into (lib/game/mines.ts, `MineWorld`).

import type { MineWorld } from '../src/lib/game/mines'

/** Nobody on turn, and no shells wanted. */
export const NO_SHELLS: Pick<MineWorld, 'side' | 'drop'> = { side: () => [], drop: () => null }
