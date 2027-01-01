// PHASE 002 (domain) — #1624: no bang shakes the camera in a network battle. What the
// scene answers the sound with (three/battle/soundWorld.ts), a camera that only counts.

import { expect, test } from '@playwright/test'

import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { soundWorld } from '../src/renderer/src/three/battle/soundWorld'

const FAR = 3000

const shakes = (networkGame: boolean): number[] => {
  const shaken: number[] = []
  const core = { chase: { shake: (distance: number) => void shaken.push(distance) } }
  soundWorld(core as unknown as SceneCore, networkGame).shake(FAR)
  return shaken
}

test('a bang shakes the camera of a battle on one machine, and of no network battle', { tag: '@nodata' }, () => {
  expect(shakes(false)).toEqual([FAR])
  // exe: weapons/fire/shake-and-tremor.md, 0x4A0520..0x4A0527 — the setter returns at once.
  expect(shakes(true)).toEqual([])
})
