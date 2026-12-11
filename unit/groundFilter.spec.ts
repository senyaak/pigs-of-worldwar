// How a ground texture is sampled (#354): magnified and minified bilinearly,
// with no mip levels.
//
// `[exe]` objects/prop-texturing.md § The states it is drawn under: the
// library writes MAGFILTER and MINFILTER once each, both LINEAR, in its
// start-up state routine (dll 0x10006380, the writes at 0x10006521 and
// 0x10006535), and MIPFILTER never; no other filter write in its code, so one
// state draws everything. The ground is drawn by that same library
// (terrain/notes.md, the draw loop near dll 0x100037A0). scanner/board.md has
// the same two writes. Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { groundMap } from '../src/renderer/src/three/terrain'

test('R1 (#354) a ground texture magnifies and minifies LINEAR, with no mip levels', { tag: '@nodata' }, () => {
  const map = groundMap(new Uint8Array(32 * 32 * 4), 32, 32)
  // exe: objects/prop-texturing.md, dll 0x10006521 — MAGFILTER LINEAR.
  expect(map.magFilter).toBe(THREE.LinearFilter)
  // exe: objects/prop-texturing.md, dll 0x10006535 — MINFILTER LINEAR, and
  // MIPFILTER never written: no mip levels, so no mipmap filter either.
  expect(map.minFilter).toBe(THREE.LinearFilter)
  expect(map.generateMipmaps).toBe(false)
  expect(map.mipmaps).toEqual([])
})
