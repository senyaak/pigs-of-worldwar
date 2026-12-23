// The battle's core with nothing moving in it: every thing the battle's waits ask
// (lib/game/battle/waits.ts) is still. A spec puts the one thing it is about over it.

import type { BattleCore } from '../src/lib/game/battle/core'

export const stillCore = (over: object): BattleCore => {
  const no = { live: () => 0, running: () => false, holding: () => false, waiting: () => 0 }
  return {
    game: { currentPig: null },
    anim: { animating: () => false },
    shots: { busy: () => false },
    grenades: no,
    mines: { live: () => 0 },
    swings: { running: () => false },
    effects: { busy: () => false },
    numbers: no,
    tumbles: no,
    corpses: { playing: () => 0 },
    airDrops: { falling: () => 0 },
    // …no crate thrown, let fall or sinking (lib/game/wokenCrates.ts).
    wokenCrates: { awake: () => 0, sinking: () => false },
    // …no drum alight and no pickup nudged (lib/game/pickupDamage.ts).
    pickupDamage: { counting: () => false },
    // …no arrival's crate counting its frames (lib/game/crateCountdown.ts).
    scenery: { holding: () => false, counting: () => false },
    walkHome: no,
    madRun: no,
    jetpack: { live: () => false },
    guided: { live: () => false },
    homing: { live: () => false },
    airships: no,
    hullWater: no,
    buildings: no,
    indoors: { all: () => [] },
    woken: { awake: () => 0, counting: () => false },
    ejects: no,
    state: {
      loco: { airborne: null, getUp: 0 },
      climbing: null,
      leaving: null,
      carry: null,
      pending: [],
      walkAway: null,
      wade: null,
      settle: null,
      settleOwed: false
    },
    ...over
  } as unknown as BattleCore
}
