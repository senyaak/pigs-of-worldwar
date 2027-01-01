// The mood's fog (#721): where it begins and where it is full, in world
// units; the dome left out of it; the background the fog colour; the
// targeting view's fade pushing it away; and the moods' two colour triples
// painting nothing. Pure, no Electron: the lib's table and the scene's own
// builders. The canvas is e2e/002/sky-fog-paint.spec.ts.
//
// `[exe]` `sky/fog-distance.md`, `sky/notes.md` § What else the mood decides,
// `sky/weather-values.md` and `library/sky-fade.md`, all in the disasm repo.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FOG_SCALE, MAP_SKY, SKY_ARCHIVES, SKY_FOG, skyFogFor } from '../src/lib/game/sky'
import { SKY_FADE_CLEAR, fogAtFade, stepSkyFade } from '../src/lib/game/skyFade'
import type { Model, Sky } from '../src/renderer/src/api'
import { buildFog } from '../src/renderer/src/three/fog'
import { buildSky } from '../src/renderer/src/three/sky'

/** One map of each mood, by the mission table (lib/game/sky.ts, `MAP_SKY`). */
const mapOf = (mood: number): string => {
  const map = Object.keys(MAP_SKY).find((one) => MAP_SKY[one] === mood)
  if (map === undefined) throw new Error(`no map wears mood ${mood}`)
  return map
}

test('R1 the fog begins and is full at eight times the mood pair, in world units', { tag: '@nodata' }, () => {
  // exe: sky/fog-distance.md, rhw = 8 / D on every vertex (8.0 at _d3d.dll
  // 0x100200F8, the fdiv at 0x10008272) — read by eye distance a fog number is
  // 1/8 of a world unit; afSetFog (0x100096F0) passes the pair unchanged.
  expect(FOG_SCALE).toBe(8)
  // exe: sky/fog-distance.md § Which depth D3D's fog reads, the table: the
  // mood switch at 0x485ED4 (sky/notes.md) times 8.
  const want: Record<(typeof SKY_ARCHIVES)[number], [number, number]> = {
    coldsky: [1904, 36192],
    desert: [1904, 28568],
    night1: [1904, 21992],
    space: [1904, 21992],
    ominous: [3400, 17000],
    sunny: [1904, 32384],
    sunrise: [1904, 32384],
    sunset: [1904, 32384],
    toy: [1904, 32384]
  }
  for (const mood of [0, 1, 2, 5, 6, 7, 8, 9, 10]) {
    const map = mapOf(mood)
    const { near, far } = skyFogFor(map)
    expect([near, far], `${map}, ${SKY_ARCHIVES[mood]}`).toEqual(want[SKY_ARCHIVES[mood]])
  }
})

test('R1 the scene fog is linear from there, in the mood colour', { tag: '@nodata' }, () => {
  const scene = new THREE.Scene()
  // ARTGUN is sunny: 238..4048 and (208, 215, 224) (sky/notes.md, the arm
  // 0x4857BB); FOGTABLEMODE 3, D3DFOG_LINEAR (_d3d.dll 0x1000976F) is three's
  // Fog, not FogExp2.
  const art = buildFog({ scene, fog: skyFogFor('ARTGUN') })
  expect(scene.fog).toBeInstanceOf(THREE.Fog)
  const fog = scene.fog as THREE.Fog
  expect([fog.near, fog.far]).toEqual([1904, 32384])
  expect(fog.color.getHex(THREE.SRGBColorSpace)).toBe(0xd0d7e0)
  art.dispose()
  expect(scene.fog).toBeNull()
})

test('R2 the sky dome is never fogged', { tag: '@nodata' }, () => {
  // exe: _d3d.dll 0x1000D4D4 and 0x1000D7AD — afDrawObj turns FOGENABLE off
  // for an object whose +0x48 is 2, which only the dome's halves are
  // (sky/fog-distance.md § What the fog does not touch).
  const triangle = (): Model => ({
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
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
    above: triangle(),
    below: triangle(),
    textures: [{ name: 'sunny1', width: 1, height: 1, rgba: new Uint8Array([10, 20, 30, 0]) }]
  }
  const root = new THREE.Group()
  const art = buildSky({ root, sky })
  const materials: THREE.Material[] = []
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) materials.push(...(node.material as THREE.Material[]))
  })
  expect(materials).toHaveLength(2)
  for (const material of materials) expect((material as THREE.MeshBasicMaterial).fog).toBe(false)
  art.dispose()
})

test('R3 the background is a flat field of the fog colour, and goes with the battle', { tag: '@nodata' }, () => {
  const scene = new THREE.Scene()
  const viewers = new THREE.Color(0x23271d)
  scene.background = viewers
  // exe: _d3d.dll 0x1000B6E0, the backdrop quad in the colour afSetFog keeps
  // (read at 0x1000B6E9, kept at 0x100097AA); ominous is (143, 175, 205)
  // (sky/notes.md, the arm 0x4856AD).
  const art = buildFog({ scene, fog: skyFogFor('TRENCH') })
  expect(scene.background).toBeInstanceOf(THREE.Color)
  expect((scene.background as THREE.Color).getHex(THREE.SRGBColorSpace)).toBe(0x8fafcd)
  art.dispose()
  expect(scene.background).toBe(viewers)
})

test('R4 the targeting fade steps 16 a frame, 16 frames each way', { tag: '@nodata' }, () => {
  // exe: library/sky-fade.md § The step — L starts 255 (.data 0x1002BE68),
  // down 16 a drawn frame not below 0 (0x100033A9..0x100033BC), up 16 not
  // above 255 (0x100033EB..0x1000340B).
  expect(SKY_FADE_CLEAR).toBe(255)
  let level = SKY_FADE_CLEAR
  const down: number[] = []
  while (level > 0) down.push((level = stepSkyFade(level, true)))
  expect(down).toHaveLength(16)
  expect(down.slice(0, 2)).toEqual([239, 223])
  expect(stepSkyFade(0, true)).toBe(0)
  const up: number[] = []
  while (level < SKY_FADE_CLEAR) up.push((level = stepSkyFade(level, false)))
  expect(up).toHaveLength(16)
  expect(up.slice(-2)).toEqual([240, 255])
  expect(stepSkyFade(SKY_FADE_CLEAR, false)).toBe(SKY_FADE_CLEAR)
})

test('R4 the fade pushes both ends (255 − L)·30 further, gone at 0', { tag: '@nodata' }, () => {
  const sunny = skyFogFor('ARTGUN')
  // exe: library/sky-fade.md § The step, FOGSTART/FOGEND = afSetFog's two +
  // (255 − L)·30 (0x10003451, 0x10003463); sky/fog-distance.md § The
  // targeting view lifts the fog — 7650 at L = 0, 61 200 world units.
  expect(fogAtFade(sunny, SKY_FADE_CLEAR)).toEqual(sunny)
  const lifted = fogAtFade(sunny, 0)
  expect([lifted.near, lifted.far]).toEqual([(238 + 7650) * 8, (4048 + 7650) * 8])
  expect(lifted.near).toBe(1904 + 61_200)
  expect(lifted.color).toEqual(sunny.color)

  const scene = new THREE.Scene()
  const art = buildFog({ scene, fog: sunny })
  const fog = scene.fog as THREE.Fog
  art.fade(239)
  expect([fog.near, fog.far]).toEqual([1904 + 16 * 30 * 8, 32384 + 16 * 30 * 8])
  art.fade(SKY_FADE_CLEAR)
  expect([fog.near, fog.far]).toEqual([1904, 32384])
  art.dispose()
})

test('R5 the moods carry no sky colours: the fog and its colour only', { tag: '@nodata' }, () => {
  // exe: sky/weather-values.md — the two triples per mood (0x4D5E80) go only
  // to afSetWeatherValues, which stores them at 0x11B8A6F8.. and nothing
  // reads them: no gradient is drawn from them.
  expect(SKY_FOG).toHaveLength(SKY_ARCHIVES.length)
  for (const fog of SKY_FOG) expect(Object.keys(fog).sort()).toEqual(['color', 'far', 'near'])
  const scene = new THREE.Scene()
  const art = buildFog({ scene, fog: skyFogFor('ARTGUN') })
  // One colour behind everything, not a texture a gradient would need.
  expect(scene.background).toBeInstanceOf(THREE.Color)
  art.dispose()
})
