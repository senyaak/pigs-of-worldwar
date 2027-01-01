// PHASE 002 (domain) — #1624: no blast shakes the camera in a network battle. The
// scene's own listeners on a battle's bus, with a camera that only counts.

import { expect, test } from '@playwright/test'

import { HEAL_EFFECT_ID } from '../src/lib/game/blast'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { listen } from '../src/renderer/src/three/battle/listeners'
import type { SceneListeners } from '../src/renderer/src/three/battle/listeners'

const AT = { x: 1, y: 2, z: 3 }
const blast = (effect: number): BattleEvent => ({ kind: 'blasted', at: AT, effect }) as unknown as BattleEvent

const shakes = (networkGame: boolean, effect: number): unknown[] => {
  const bus = createBus()
  const shaken: unknown[] = []
  const scene = { bus, networkGame, chase: { shake: (at: unknown) => shaken.push(at) } }
  listen(scene as unknown as SceneListeners)
  bus.emit(blast(effect))
  return shaken
}

test('a blast shakes the camera of a battle on one machine, and of no network battle', { tag: '@nodata' }, () => {
  const bang = HEAL_EFFECT_ID + 1
  expect(shakes(false, bang)).toEqual([AT])
  // exe: weapons/fire/shake-and-tremor.md, 0x4A0520..0x4A0527 — the setter returns at once.
  expect(shakes(true, bang)).toEqual([])
})
