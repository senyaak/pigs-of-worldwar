// The TARGETING VIEW dims the sky and lifts the haze, and the pause's flight does
// not (#722). Pure: the fade's own level (three/skyFade.ts), and the sky's
// builder (three/sky.ts) laying it on a dome built to order, its fog and the
// scene's background.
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
import { FOG_SCALE, SKY_FOG } from '../src/lib/game/sky'
import type { Model, Sky } from '../src/renderer/src/api'
import { buildSky } from '../src/renderer/src/three/sky'
import {
  FADE_FULL,
  advanceSkyFade,
  createSkyFade,
  fogPush,
  stepSkyFade
} from '../src/renderer/src/three/skyFade'

test('entering, the level falls 16 a frame and is at 0 on the 16th', { tag: '@nodata' }, () => {
  const fade = createSkyFade()
  // exe: library/sky-fade.md — `[0x1002BE68]` starts 255 (`.data`).
  expect(fade.level).toBe(255)
  const levels: number[] = []
  for (let frame = 0; frame < 17; frame++) {
    stepSkyFade(fade, true)
    levels.push(fade.level)
  }
  // exe: 0x100033A9..0x100033BC — L −= 16, not below 0: 239 … 15, then 0, and
  // there it stays.
  expect(levels.slice(0, 15)).toEqual(Array.from({ length: 15 }, (_, k) => 239 - 16 * k))
  expect(levels[15]).toBe(0)
  expect(levels[16]).toBe(0)
})

test('leaving, it climbs 16 a frame and is back at 255 on the 16th', { tag: '@nodata' }, () => {
  const fade = { level: 0, carry: 0 }
  const levels: number[] = []
  for (let frame = 0; frame < 17; frame++) {
    stepSkyFade(fade, false)
    levels.push(fade.level)
  }
  // exe: 0x100033EB..0x1000340B — L += 16; at 255 or more, 255: 16 … 240, then
  // 255, and it rests.
  expect(levels.slice(0, 15)).toEqual(Array.from({ length: 15 }, (_, k) => 16 + 16 * k))
  expect(levels[15]).toBe(FADE_FULL)
  expect(levels[16]).toBe(FADE_FULL)
})

test('at rest nothing moves: the pause’s flight, which never raises the flag', { tag: '@nodata' }, () => {
  // exe: library/sky-fade.md § Who switches them — mode 7 makes no call, and
  // the flag it inherits is always down; the flush does nothing at 255 with
  // the flag down (0x100033DB..0x100033E9).
  const fade = createSkyFade()
  for (let frame = 0; frame < 100; frame++) stepSkyFade(fade, false)
  expect(fade.level).toBe(255)
  expect(fogPush(fade.level)).toBe(0)
})

test('a fade counts whole steps out of the pictures’ own time', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x47FC49 — one picture a pass, only on a pass
  // that ran a step: a 40 ms step is one level's move.
  const fade = createSkyFade()
  expect(advanceSkyFade(fade, true, FRAME_SECONDS / 2)).toBe(255)
  expect(advanceSkyFade(fade, true, FRAME_SECONDS / 2)).toBe(239)
  // 16 steps' worth of pictures in sixtieths: the whole fade.
  for (let picture = 0; picture < 39; picture++) advanceSkyFade(fade, true, 1 / 60)
  expect(advanceSkyFade(fade, true, 15 * FRAME_SECONDS - 39 / 60)).toBe(0)
})

test('a full fade stands the fog 7650 further out: a sunny map’s 238..4048 at 7888..11698', { tag: '@nodata' }, () => {
  // exe: 0x100033C2..0x100033D5 — v = (255 − L) × 30, onto both bases.
  expect(fogPush(0)).toBe(7650)
  expect(fogPush(239)).toBe(480)
  // exe: library/sky-fade.md § What the player sees — on a sunny map fog from
  // 238 to 4048 becomes fog from 7888 to 11698 (the mood table, 0x4856A6).
  const sunny = SKY_FOG[6]
  expect(sunny.near / FOG_SCALE + fogPush(0)).toBe(7888)
  expect(sunny.far / FOG_SCALE + fogPush(0)).toBe(11698)
})

/** One triangle of a dome, with a texture and without. */
const half = (): Model => ({
  positions: new Float32Array([0, -100, 100, 100, -100, 0, 0, -15778, 0]),
  normals: new Float32Array(9),
  uvs: new Float32Array(6),
  boneIndices: new Int16Array(3),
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

test('the sky laid on the scene: dome black, background black, fog pushed; back on leaving', { tag: '@nodata' }, () => {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x23271d)
  const before = scene.background.clone()
  const root = new THREE.Group()
  const fog = SKY_FOG[6]
  const art = buildSky({ root, scene, sky, fog })
  const eye = new THREE.Vector3()
  const haze = (): THREE.Fog => scene.fog as THREE.Fog

  art.follow(eye, false, FRAME_SECONDS)
  expect(domeGreys(root).every((grey) => grey === 1)).toBe(true)
  expect(haze().near).toBe(fog.near)

  // exe: 16 drawn frames of mode 9 — the dome's vertices grey 0 (0x1000841D),
  // the background under black at alpha 255 (0x1000B819..0x1000B841), both fog
  // distances 7650 out, `FOG_SCALE` world units each.
  for (let frame = 0; frame < 16; frame++) art.follow(eye, true, FRAME_SECONDS)
  expect(art.state(eye).fade).toBe(0)
  expect(domeGreys(root)).toEqual([0, 0])
  expect((scene.background as THREE.Color).getHex()).toBe(0)
  expect(haze().near).toBe(fog.near + 7650 * FOG_SCALE)
  expect(haze().far).toBe(fog.far + 7650 * FOG_SCALE)

  // …and half way back the art is times the level, on the screen: an sRGB grey.
  for (let frame = 0; frame < 8; frame++) art.follow(eye, false, FRAME_SECONDS)
  expect(art.state(eye).fade).toBe(128)
  const grey = new THREE.Color().setRGB(128 / 255, 128 / 255, 128 / 255, THREE.SRGBColorSpace).r
  expect(domeGreys(root)[0]).toBeCloseTo(grey, 6)
  expect(haze().near).toBe(fog.near + 127 * 30 * FOG_SCALE)

  // exe: 16 frames each way — back where `afSetFog` put it, exactly.
  for (let frame = 0; frame < 8; frame++) art.follow(eye, false, FRAME_SECONDS)
  expect(art.state(eye).fade).toBe(255)
  expect(domeGreys(root)).toEqual([1, 1])
  expect((scene.background as THREE.Color).getHex()).toBe(before.getHex())
  expect(haze().near).toBe(fog.near)
  expect(haze().far).toBe(fog.far)
  art.dispose()
})
