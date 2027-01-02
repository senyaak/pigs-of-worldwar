// A PIG CROSSES THE WATER'S EDGE, and the splash, effect 0x0E, stands there.
//
// `[exe]` `water/splash.md` (the disasm repo). In: the splash routine 0x470190 (its effect
// 0x470223) is called for a step that comes down in the water (0x46BC87, 0x46BCCA), for a
// fall, a flight or a canopy that ends in it (0x470BA7, 0x4714AF, 0x471C19) and for the way
// out of a vehicle that stands on it (0x47CA84). Out: the step that takes the feet onto dry
// ground (0x46BDB6) or up onto something, the water still under it or not (0x46BF2A). One
// each time, whatever the class and whoever's turn it is, at the pig after the step; the
// effect puts its own y on the water (0x488C19).
//
// So it is every pig's, a dead one's as its fall ends in the water too. Not its: a pig
// thrown out of the water, which no arm of the step sees leave; one coming up off a skip
// (lib/game/landing.ts has that splash); and one in a mount, whose update is not run
// (0x46D74F..0x46D761).
//
// What is heard is the renderer's own watch on the acting pig (audio/battle.ts, `follow`).
//
// Pure, game space (Y-down).

import type { Emit } from './events'
import type { Pig } from './game'
import { isDead } from './health'
import { inWater } from './locomotion'
import type { TerrainQuery } from './terrain'

export interface WaterCrossingsWorld {
  /** Every pig on the field. */
  pigs: () => readonly Pig[]
  query: TerrainQuery
  /** Whether it is in the air: thrown, falling, under a canopy or under a jetpack. */
  offTheGround: (pig: Pig) => boolean
  /** Whether a mount has its body. */
  inside: (pig: Pig) => boolean
}

export interface WaterCrossings {
  /** Look at every pig where it now is, and tell who has gone in or come out since the
   * last look. */
  update(): void
}

enum Footing {
  Wet,
  Dry,
  /** In the air or in a mount. */
  None
}

export function createWaterCrossings(world: WaterCrossingsWorld, emit: Emit): WaterCrossings {
  /** How each pig stood at the last look. One not looked at yet, or back on the field,
   * has gone nowhere. */
  const stood = new Map<Pig['id'], Footing>()

  const footingOf = (pig: Pig): Footing => {
    if (world.inside(pig) || world.offTheGround(pig)) return Footing.None
    const { x, y, z } = pig.position
    return inWater(world.query, x, z, y) ? Footing.Wet : Footing.Dry
  }

  const crossed = (pig: Pig, was: Footing, now: Footing): boolean =>
    now === Footing.Wet ? was !== Footing.Wet : now === Footing.Dry && was === Footing.Wet && !isDead(pig)

  return {
    update() {
      for (const pig of world.pigs()) {
        if (pig.gone) {
          stood.delete(pig.id)
          continue
        }
        const was = stood.get(pig.id)
        const now = footingOf(pig)
        stood.set(pig.id, now)
        if (was === undefined || !crossed(pig, was, now)) continue
        const { x, z } = pig.position
        emit({ kind: 'waterCrossed', pig: pig.id, at: { x, y: world.query.surface(x, z), z } })
      }
    }
  }
}
