// The TARGETING VIEW dims the sky and lifts the haze, and the pause's flight does
// not (#722). Pure: the fade's clock (three/skyFade.ts) around the library's
// step (lib/game/skyFade.ts, whose step and fog push unit/skyFog.spec.ts
// pins), the dome's dimming (three/sky.ts) and the background's (three/fog.ts),
// all on a scene built to order.
//
// `[exe]` `library/sky-fade.md` in the disasm repo: mode 9 raises
// `afStartSkyFade` and every mode but 7 and 9 lowers it (0x44E9F0, its callers
// 0x49FCD7 and 0x49FD9B; mode 7 makes no call, 0x49FAF9..0x49FC1D, 0x49FD8F);
// the dll's flush moves the level 16 a drawn frame between 0 and 255
// (0x10003380..0x10003463), greys the dome by it (0x1000841D..0x1000843C),
// blacks out the background at 255 less it (0x1000B809..0x1000B841) and pushes
// both fog distances `(255 − level) × 30` out (0x100033C2..0x10003463). A
// drawn frame is a battle step (`scale/frame-rate.md`, 0x47FC49).

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { FOG_SCALE, skyFogFor } from '../src/lib/game/sky'
import { SKY_FADE_CLEAR } from '../src/lib/game/skyFade'
import type { Model, Sky } from '../src/renderer/src/api'
import { buildFog } from '../src/renderer/src/three/fog'
import { buildSky } from '../src/renderer/src/three/sky'
import { advanceSkyFade, createSkyFadeClock } from '../src/renderer/src/three/skyFade'

test('a fade counts whole steps out of the pictures’ own time', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x47FC49 — one picture a pass, only on a pass
  // that ran a step: a 40 ms step is one level's move, 16 down
  // (0x100033A9..0x100033BC).
  const clock = createSkyFadeClock()
  // exe: library/sky-fade.md — `[0x1002BE68]` starts 255 (`.data`).
  expect(clock.level).toBe(255)
  expect(advanceSkyFade(clock, true, FRAME_SECONDS / 2)).toBe(255)
  expect(advanceSkyFade(clock, true, FRAME_SECONDS / 2)).toBe(239)
  // 16 steps' worth of pictures in sixtieths: the whole fade.
  for (let picture = 0; picture < 39; picture++) advanceSkyFade(clock, true, 1 / 60)
  expect(advanceSkyFade(clock, true, 15 * FRAME_SECONDS - 39 / 60)).toBe(0)
})

test('at rest nothing moves: the pause’s flight, which never raises the flag', { tag: '@nodata' }, () => {
  // exe: library/sky-fade.md § Who switches them — mode 7 makes no call, and
  // the flag it inherits is always down; the flush does nothing at 255 with
  // the flag down (0x100033DB..0x100033E9).
  const clock = createSkyFadeClock()
  for (let frame = 0; frame < 100; frame++) advanceSkyFade(clock, false, FRAME_SECONDS)
  expect(clock.level).toBe(SKY_FADE_CLEAR)
})

/** One triangle of a dome, with a texture. */
const half = (): Model => ({
  positions: new Float32Array([0, -100, 100, 100, -100, 0, 0, -15778, 0]),
  normals: new Float32Array(9),
  uvs: new Float32Array(6),
  boneIndices: new Int16Array(3),
  lightBone: 0,
  groups: [{ start: 0, count: 3, texture: 0 }],
  triangleCount: 1,
  sourceTriangles: 1,
  sourceQuads: 0,
  vertexCount: 3
})

const sky: Sky = {
  name: 'sunny',
  above: half(),
  below: half(),
  textures: [{ name: 'skin', width: 1, height: 1, rgba: new Uint8Array([90, 120, 200, 255]) }]
}

const domeGreys = (root: THREE.Object3D): number[] => {
  const greys: number[] = []
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      for (const material of node.material as THREE.MeshBasicMaterial[]) greys.push(material.color.r)
    }
  })
  return greys
}

test('the dome’s art is times the level on the screen: black at 0, as painted at 255', { tag: '@nodata' }, () => {
  const root = new THREE.Group()
  const art = buildSky({ root, sky })
  expect(domeGreys(root)).toEqual([1, 1])
  // exe: 0x1000841D..0x1000843C — every vertex of the dome grey `level`, the
  // art MODULATEd by it: grey 0 is black.
  art.fade(0)
  expect(domeGreys(root)).toEqual([0, 0])
  // …and half way, the art times 128/255 on the screen: an sRGB grey.
  art.fade(128)
  const grey = new THREE.Color().setRGB(128 / 255, 128 / 255, 128 / 255, THREE.SRGBColorSpace).r
  for (const one of domeGreys(root)) expect(one).toBeCloseTo(grey, 6)
  art.fade(SKY_FADE_CLEAR)
  expect(domeGreys(root)).toEqual([1, 1])
  art.dispose()
})

test('the background goes black on the same level and back to the fog colour', { tag: '@nodata' }, () => {
  const scene = new THREE.Scene()
  // ARTGUN is sunny: the fog colour (208, 215, 224) (sky/notes.md, the arm
  // 0x4857BB), the backdrop's own (0x1000B6E9).
  const fog = skyFogFor('ARTGUN')
  const art = buildFog({ scene, fog })
  const background = (): number => (scene.background as THREE.Color).getHex(THREE.SRGBColorSpace)
  expect(background()).toBe(0xd0d7e0)
  // exe: 0x1000B809..0x1000B841 — while the level is under 255 the quad is
  // laid again black at alpha 255 − level: at 0, black.
  art.fade(0)
  expect(background()).toBe(0)
  // …at 128 the fog colour times 128/255, byte for byte.
  art.fade(128)
  const channels = (scene.background as THREE.Color).clone().convertLinearToSRGB()
  expect(Math.round(channels.r * 255)).toBe(Math.round((208 * 128) / 255))
  expect(Math.round(channels.g * 255)).toBe(Math.round((215 * 128) / 255))
  expect(Math.round(channels.b * 255)).toBe(Math.round((224 * 128) / 255))
  // exe: at 255 the second quad is not laid (0x1000B809..0x1000B813).
  art.fade(SKY_FADE_CLEAR)
  expect(background()).toBe(0xd0d7e0)
  art.dispose()
})

test('the view’s frames laid on the scene: dome and background black, fog lifted; back on leaving', { tag: '@nodata' }, () => {
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  const fog = skyFogFor('ARTGUN')
  const dome = buildSky({ root, sky })
  const haze = buildFog({ scene, fog })
  const clock = createSkyFadeClock()
  /** One drawn frame of the battle's, the view up or not (three/battle.ts). */
  const frame = (target: boolean): void => {
    const level = advanceSkyFade(clock, target, FRAME_SECONDS)
    dome.fade(level)
    haze.fade(level)
  }
  const sceneFog = scene.fog as THREE.Fog

  // exe: 16 drawn frames of mode 9 — the dome grey 0, the background under
  // black at alpha 255, both fog distances 7650 out, `FOG_SCALE` world units
  // each (library/sky-fade.md § What the player sees: a sunny map's 238..4048
  // becomes 7888..11698).
  for (let one = 0; one < 15; one++) frame(true)
  expect(domeGreys(root)[0]).toBeGreaterThan(0)
  frame(true)
  expect(clock.level).toBe(0)
  expect(domeGreys(root)).toEqual([0, 0])
  expect((scene.background as THREE.Color).getHex()).toBe(0)
  expect([sceneFog.near, sceneFog.far]).toEqual([7888 * FOG_SCALE, 11698 * FOG_SCALE])

  // exe: 16 frames back up (0x100033EB..0x1000340B) — back where `afSetFog`
  // put it, exactly.
  for (let one = 0; one < 16; one++) frame(false)
  expect(clock.level).toBe(255)
  expect(domeGreys(root)).toEqual([1, 1])
  expect((scene.background as THREE.Color).getHex(THREE.SRGBColorSpace)).toBe(0xd0d7e0)
  expect([sceneFog.near, sceneFog.far]).toEqual([fog.near, fog.far])
  dome.dispose()
  haze.dispose()
})
