// How a model's texture is sampled and cut (#353): magnified and minified
// bilinearly with no mip levels, cut where the filtered alpha is under 8 of
// 255, and a see-through texture blended.
//
// `[exe]` objects/prop-texturing.md § The states it is drawn under: the
// library's start-up state routine (dll 0x10006380) writes MAGFILTER and
// MINFILTER once each, both LINEAR (0x10006521, 0x10006535), and MIPFILTER
// never; it turns the alpha test on with ALPHAREF 8 (0x10006556) and ALPHAFUNC
// GREATEREQUAL (0x10006565); the object arm of the flush turns
// ALPHABLENDENABLE on (0x10004831) and sets no blend factors, so the device's
// start-up SRCALPHA / INVSRCALPHA stand (0x100063E6, 0x100063F5); ZWRITEENABLE
// is 1 and stays so (library/coplanar-faces.md, 0x1000638C). A texture is
// see-through when a texel is the key colour, uploaded with alpha 0
// (library/notes.md § Sprite TIM transparency, 0x1001350E). Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { ALPHA_CUT, hasSeeThrough, modelMap, textureMaterial } from '../src/renderer/src/three/modelMesh'

const SIZE = 8

/** An 8×8 texture, every texel opaque but — if asked — one of alpha 0. */
function texture(holes: boolean): { name: string; width: number; height: number; rgba: Uint8Array } {
  const rgba = new Uint8Array(SIZE * SIZE * 4).fill(200)
  for (let alpha = 3; alpha < rgba.length; alpha += 4) rgba[alpha] = 255
  if (holes) rgba.fill(0, 4 * 9, 4 * 10)
  return { name: holes ? 'leaf' : 'wall', width: SIZE, height: SIZE, rgba }
}

const sampled = (material: THREE.Material): THREE.Texture => {
  if (!(material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshStandardMaterial)) {
    throw new Error('a model material is basic or standard')
  }
  if (material.map === null) throw new Error('a model material has its map')
  return material.map
}

test('R1 (#353) a model texture magnifies and minifies LINEAR, with no mip levels', { tag: '@nodata' }, () => {
  for (const lit of [false, true]) {
    const map = sampled(textureMaterial(texture(false), lit))
    // exe: objects/prop-texturing.md, dll 0x10006521 — MAGFILTER LINEAR.
    expect(map.magFilter).toBe(THREE.LinearFilter)
    // exe: dll 0x10006535 — MINFILTER LINEAR; MIPFILTER never written, so no
    // mip levels and no mipmap filter.
    expect(map.minFilter).toBe(THREE.LinearFilter)
    expect(map.generateMipmaps).toBe(false)
    expect(map.mipmaps).toEqual([])
  }
})

test('R1 (#353) the face alternates are uploaded the same way', { tag: '@nodata' }, () => {
  // three/faces.ts hands every FACES.MTD alternate to `modelMap`, the skins' own
  // upload. exe: dll 0x10006521 / 0x10006535, one filter state for everything.
  const map = modelMap(texture(false), 'eyes001')
  expect(map.name).toBe('eyes001')
  expect(map.magFilter).toBe(THREE.LinearFilter)
  expect(map.minFilter).toBe(THREE.LinearFilter)
  expect(map.generateMipmaps).toBe(false)
})

test('R2 (#353) a fragment is cut under alpha 8 of 255 and a see-through texture blends', { tag: '@nodata' }, () => {
  // exe: dll 0x10006556 ALPHAREF 8, 0x10006565 ALPHAFUNC GREATEREQUAL — three
  // discards under `alphaTest`, so 8/255 draws alpha 8 and cuts alpha 7.
  expect(ALPHA_CUT).toBe(8 / 255)
  for (const lit of [false, true]) {
    const leaf = textureMaterial(texture(true), lit)
    expect(leaf.alphaTest).toBe(8 / 255)
    // exe: dll 0x10004831 ALPHABLENDENABLE 1, factors the device's start-up
    // SRCALPHA / INVSRCALPHA (0x100063E6, 0x100063F5): three's normal blending,
    // written out so it holds in the opaque pass (three/drawOrder.ts).
    expect(leaf.transparent).toBe(false)
    expect(leaf.blending).toBe(THREE.CustomBlending)
    expect(leaf.blendEquation).toBe(THREE.AddEquation)
    expect(leaf.blendSrc).toBe(THREE.SrcAlphaFactor)
    expect(leaf.blendDst).toBe(THREE.OneMinusSrcAlphaFactor)
    // exe: library/coplanar-faces.md, 0x1000638C — Z writes stay on.
    expect(leaf.depthWrite).toBe(true)

    // UNCHANGED: an opaque texture blends to itself, so it stays in the opaque
    // pass unblended; the same cut, which none of its texels reaches.
    const wall = textureMaterial(texture(false), lit)
    expect(wall.alphaTest).toBe(8 / 255)
    expect(wall.transparent).toBe(false)
    expect(wall.blending).toBe(THREE.NormalBlending)
  }
})

test('R2 (#353) a texture is see-through when one texel is alpha 0', { tag: '@nodata' }, () => {
  // exe: library/notes.md § Sprite TIM transparency, dll 0x1001350E — the
  // texture's flag is set by a key-colour texel, which arrives as alpha 0.
  expect(hasSeeThrough(texture(true).rgba)).toBe(true)
  expect(hasSeeThrough(texture(false).rgba)).toBe(false)
})
