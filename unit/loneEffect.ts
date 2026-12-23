// One effect alone in the world, with everything its stages build: each child is an
// entry of its own in the list (lib/game/effectList.ts), and a spec
// about a row asks what the row shows, whichever entry carries it.

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { beginEffect, rowRoom, waitedOn } from '../src/lib/game/effects'
import type { Effect, HitEffect } from '../src/lib/game/effects'
import { createEffectList } from '../src/lib/game/effectList'
import { GAS_ROOM } from '../src/lib/game/gasPuffs'
import type { Random } from '../src/lib/game/random'

/** What a list of entries shows, in the list's order. */
export type Carried = Pick<Effect, 'rings' | 'smoke' | 'clouds' | 'jets' | 'streamers'>

export const carried = (live: readonly Effect[]): Carried => ({
  rings: live.flatMap((one) => one.rings),
  smoke: live.flatMap((one) => one.smoke),
  clouds: live.flatMap((one) => one.clouds),
  jets: live.flatMap((one) => one.jets),
  streamers: live.flatMap((one) => one.streamers)
})

export interface LoneEffect extends Carried, Pick<Effect, 'gas' | 'at'> {
  /** Whole frames of it, one unless said, in a single update of the list. */
  step(random?: Random, frames?: number): void
  /** Whether nothing of it is waited on any more. */
  over(): boolean
}

export function loneEffect(row: HitEffect, at: Effect['at']): LoneEffect {
  let stream: Random = Math.random
  const list = createEffectList(() => stream())
  const live = list.all()
  const parent = list.make(row.gas === undefined ? rowRoom(row) : GAS_ROOM, (berth) => beginEffect(row, at, berth))
  if (parent === null) throw new Error('loneEffect: an empty pool has a slot for it')
  return {
    get rings() {
      return carried(live).rings
    },
    get smoke() {
      return carried(live).smoke
    },
    get clouds() {
      return carried(live).clouds
    },
    get jets() {
      return carried(live).jets
    },
    get streamers() {
      return carried(live).streamers
    },
    gas: parent.gas,
    at: parent.at,
    step(random = Math.random, frames = 1) {
      stream = random
      list.owe(frames * FRAME_SECONDS)
      list.walk()
    },
    over: () => !live.some(waitedOn)
  }
}
