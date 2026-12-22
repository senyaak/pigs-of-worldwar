// PHASE 002 (drawing) — a white sprite painted in a colour.
//
// The real `tinted` (ui/sprites.ts) on the real `loadTims`, with the picture
// handed in, so it runs with no window. The bitmap made is stood in for by the
// pixels it is made of. That no canvas is read back for it while a battle loads
// is `e2e/002/load-blocks.spec.ts`.

import { test, expect } from '@playwright/test'

import { loadTims, tinted } from '../src/renderer/src/ui/sprites'
import type { Sprite } from '../src/renderer/src/ui/sprites'

/** The three browser names a sprite is made with. */
const browser = globalThis as unknown as Record<'ImageData' | 'createImageBitmap' | 'window', unknown>
const had = { ImageData: browser.ImageData, createImageBitmap: browser.createImageBitmap, window: browser.window }

/** A white texel, a shaded one, a see-through one and a half see-through one. */
const ART = [255, 255, 255, 255, 128, 64, 0, 255, 0, 0, 0, 0, 200, 100, 50, 128]

test.beforeAll(() => {
  browser.ImageData = class {
    constructor(
      readonly data: Uint8ClampedArray,
      readonly width: number,
      readonly height: number
    ) {}
  }
  browser.createImageBitmap = async (pixels: unknown) => pixels
  browser.window = {
    api: {
      loadTims: async () => ({ ok: true, images: [{ name: 'white', width: 2, height: 2, rgba: new Uint8Array(ART) }] })
    }
  }
})

test.afterAll(() => {
  Object.assign(browser, had)
})

const texels = (sprite: Sprite): number[] => Array.from((sprite.image as unknown as ImageData).data)

test('a painted sprite is every texel times the colour over 255, its alpha kept', { tag: '@nodata' }, async () => {
  const white = (await loadTims('any.mad')).get('white')
  const painted = await tinted(white, [50, 200, 50])

  expect(painted).toMatchObject({ name: 'white', width: 2, height: 2 })
  // exe: pigmap/notes.md § The colour is a DIFFUSE, 0x100064A0 — the texture
  // modulated by the diffuse: texel x diffuse / 255. The first texel is the
  // colour itself; the second is 25.1, 50.2 and 0.
  expect(texels(painted)).toEqual([50, 200, 50, 255, 25, 50, 0, 255, 0, 0, 0, 0, 39, 78, 10, 128])
})

test('painting a sprite leaves it white for the next colour', { tag: '@nodata' }, async () => {
  const white = (await loadTims('any.mad')).get('white')
  await tinted(white, [50, 200, 50])

  expect(texels(white)).toEqual(ART)
  // exe: pigmap/notes.md, 0x483B77..0x483B99 — the colour is laid on the picture
  // as it is drawn, so one drawing's colour is never in the next one's.
  expect(texels(await tinted(white, [200, 50, 50])).slice(0, 4)).toEqual([200, 50, 50, 255])
})
