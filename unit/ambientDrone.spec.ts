// PHASE 002 (domain) — THE AMBIENT AIRSHIP'S DRONE, PLACED: the `drone` event
// names the airship, and the field sound asks finds the ambient one by that
// name beside the strike airships (three/battle/soundWorld.ts).
//
// `[exe]` `objects/airship.md` § The flight — 0x49C930 plays `EN_BIP` looping
// ON THE VEHICLE, the ambient airship's as the strike airship's (0x49D001).

import { expect, test } from '@playwright/test'

import type { BattleSnapshot } from '../src/lib/game/snapshot'
import { ThingKind } from '../src/renderer/src/contracts/sound'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { soundWorld } from '../src/renderer/src/three/battle/soundWorld'

const field = (snapshot: Pick<BattleSnapshot, 'airships' | 'ambient'>): ReturnType<typeof soundWorld> =>
  soundWorld({ engine: { snapshot: () => snapshot }, game: { players: [] } } as unknown as SceneCore, false)

test('#670 R2: the ambient airship’s drone is placed where it flies, apart from a strike airship’s', { tag: '@nodata' }, () => {
  const ambient = { id: -1, x: 4000, y: -4608, z: -2000, heading: 0, roll: -20 }
  const strike = { id: 0, x: -100, y: -2048, z: 300, heading: 0 }
  const world = field({ airships: [strike], ambient })
  // exe: 0x49C930 — on the vehicle: the ambient one by its own name (−1)…
  expect(world.where({ kind: ThingKind.Airship, id: -1 })).toBe(ambient)
  // …and the strike's by its own (0x49D001), the two never confused.
  expect(world.where({ kind: ThingKind.Airship, id: 0 })).toBe(strike)
  // Gone, it is nowhere: the snapshot's `ambient` is null.
  expect(field({ airships: [], ambient: null }).where({ kind: ThingKind.Airship, id: -1 })).toBeNull()
})
