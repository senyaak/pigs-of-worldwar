// PHASE 002 (domain) — a block keyed on its own corner (lib/formats/alpha.ts).
//
// exe: `pigmap/notes.md` § The NEWSPAPER — the story and the photo are loaded
// keyed by 0x44D9C0 (second argument 1, 0x45C8E3 and 0x45C902), which sets the
// source colour key through 0x44B170 with the colour -1; 0x44B070, handed -1,
// sets no pixel and reads the surface's first pixel back as the key. So the
// key is whatever colour the block's top-left texel carries, and nothing else.

import { test, expect } from '@playwright/test'

import type { Bmp } from '../src/lib/formats/bmp'
import { punchCorner } from '../src/lib/formats/alpha'

/** A 24-bit 3×2 block, rows top to bottom, from RGB triples. */
const block = (texels: number[][]): Bmp => {
  const rgba = new Uint8Array(texels.length * 4)
  texels.forEach(([r, g, b], at) => rgba.set([r, g, b, 255], at * 4))
  return { width: 3, height: 2, rgba, palette: new Uint8Array(0), indices: new Uint8Array(0) }
}

const alphas = (rgba: Uint8Array): number[] => Array.from(rgba.filter((_, i) => i % 4 === 3))

test('the top-left texel names the key, wherever that colour stands', { tag: '@nodata' }, () => {
  // 252,3,15 — the field every story but text26 ships on (measured).
  const story = block([
    [252, 3, 15],
    [80, 78, 74],
    [252, 3, 15],
    [252, 3, 14],
    [252, 3, 15],
    [248, 0, 248]
  ])
  // Only the exact colour goes: a texel one off stays, and so does magenta,
  // which is the frontend's key and not this one.
  expect(alphas(punchCorner(story))).toEqual([0, 255, 0, 255, 0, 255])
})

test('a block on another field keys on that field', { tag: '@nodata' }, () => {
  // 255,0,0 — the photos' field and text26's (measured).
  const photo = block([
    [255, 0, 0],
    [252, 3, 15],
    [96, 96, 85],
    [255, 0, 0],
    [255, 0, 0],
    [0, 0, 0]
  ])
  expect(alphas(punchCorner(photo))).toEqual([0, 255, 255, 0, 0, 255])
})

test('the colours are left as they were', { tag: '@nodata' }, () => {
  const art = block([
    [255, 0, 0],
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
    [10, 11, 12],
    [13, 14, 15]
  ])
  const punched = punchCorner(art)
  expect(Array.from(punched.filter((_, i) => i % 4 !== 3))).toEqual(
    Array.from(art.rgba.filter((_, i) => i % 4 !== 3))
  )
  // …and the source is not touched.
  expect(alphas(art.rgba)).toEqual([255, 255, 255, 255, 255, 255])
})
