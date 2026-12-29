// PHASE 002 (domain) — how far a burst's puffs and a smoke jet's particles have flown is
// drawn 1:1, world units against a pig of 320 (three/effects.ts). No Electron: the squares
// are built and not drawn.

import { test, expect } from '@playwright/test'

import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { BAZOOKA_EFFECT } from '../src/lib/game/effects'
import { JET_HEAD_TYPE } from '../src/lib/game/smokeJets'
import { streamerMotes } from '../src/lib/game/streamers'
import { createEffectArt } from '../src/renderer/src/three/effects'
import type { EffectArt } from '../src/renderer/src/three/effects'
import { createSquareList } from '../src/renderer/src/three/squareList'
import { carried } from './loneEffect'

const AT = { x: 1000, y: -200, z: 3000 }

/** How far off the burst something stands, sideways. */
const out = (one: { x: number; z: number }): number => Math.hypot(one.x - AT.x, one.z - AT.z)

/** A bazooka's blast so many frames old, and what is drawn of it. A middling roll, so that
 * nothing is nudged (exe: effects/system.md § The particle, 0x48A6D6). */
const blastDrawn = (frames: number): { field: EffectField; art: EffectArt } => {
  const field = createEffectField(() => 0.5)
  field.blast(AT, BAZOOKA_EFFECT.id)
  for (let n = 0; n < frames; n++) field.update(FRAME_SECONDS)
  const squares = createSquareList(() => ({ width: 640, height: 480 }))
  const art = createEffectArt({ root: new THREE.Group(), squares }, null)
  art.draw(field.all())
  return { field, art }
}

// exe: effects/particle-sprite.md § The record, 0x489D21..0x489D3C — the draw hands the
// particle's own x, y and z words to the library, which takes the eye off them and turns
// them by the view (_d3d.dll 0x1000F04B..0x1000F12B): world units, no scale between. And
// the position steps by the particle's own velocity (effects/system.md § The particle,
// 0x48A74B..0x48A774).

test("#1005 R1: a burst's puffs are drawn as far off it as they have flown", { tag: '@nodata' }, () => {
  const { field, art } = blastDrawn(20)
  const flown = carried(field.all()).smoke
  const drawn = art.puffs()
  expect(drawn.map(({ at }) => at)).toEqual(flown.map(({ x, y, z }) => ({ x, y, z })))
  // exe: effects/burst.md § 0x48C160, § 0x48C860 — p2 × 3 a frame out; effects/rows.md
  // § Row 1, K — out 10, so 30 a frame. Made on frame 1 by an effect that is the world's
  // newest, it is first stepped on frame 2 (effects/child-first-update.md): 570 in the
  // nineteen frames since, near two pigs.
  expect(Math.max(...drawn.map(({ at }) => out(at)))).toBeCloseTo(570, 2)
})

test("#1005 R2: a smoke jet's head and trail are drawn as far out as they have flown", { tag: '@nodata' }, () => {
  const { field, art } = blastDrawn(12)
  const flown = carried(field.all()).jets.flatMap((jet) => streamerMotes(jet))
  const drawn = art.jets()
  expect(drawn.map(({ at }) => at)).toEqual(flown.map(({ x, y, z }) => ({ x, y, z })))
  // exe: effects/smoke-jets.md, 0x48C53D, § Where they are on — row 1's go 200 a frame out
  // from frame 3, and the first of them along x alone: 2000 in ten frames.
  const [head] = drawn.filter((one) => one.type === JET_HEAD_TYPE)
  expect(head.at.x - AT.x).toBe(2000)
  expect(head.at.z - AT.z).toBe(0)
})
