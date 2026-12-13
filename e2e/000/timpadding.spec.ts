// PHASE 000 (formats) — a sprite TIM is handed to the screen WHOLE, its
// ALIGNMENT PADDING included, as the PC exe draws it.
//
// A TIM stores its width in 16-bit units, so an image off the unit's grain
// carries filler columns the artist never painted. The PC exe draws them:
// the composer writes −1 into the 2D record's size and the library swaps the
// sentinel for the page-fitted TIM's own padded width and UVs (exe 0x483B83 /
// 0x483B9C, again at 0x482D86; dll 0x1000F1DA, du/dv from 0x10012737;
// `library/notes.md` § the 2D record's size −1). Four world-map territory
// masks and the ten clock digits ship with one full opaque filler column, and
// that column is on the screen there — so the sprite loader keeps it here.
//
// The width each sprite must come out at is read off the TIM's own pixel
// header below, not off the parser, so the spec asserts the file and the exe.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parseArchive } from '../../src/lib/formats/mad'
import { loadTims } from '../../src/main/assets'
import type { TimImage } from '../../src/main/assets'

const PMAP = 'Language/Tims/PigMap/PMAPTIMS.MAD'
const DASH = 'Language/Tims/dashtims.mad'

/**
 * Every TIM entry's PADDED width, straight from its header (docs/formats.md):
 * the CLUT block's length at +8 skips to the pixel block, whose u16 at +8 is
 * the width in 16-bit units — four texels a unit at 4 bits, two at 8.
 */
const storedWidths = (relPath: string): Map<TimImage['name'], number> => {
  const data = readFileSync(path.join(GAME_DIR, relPath))
  const out = new Map<TimImage['name'], number>()
  for (const entry of parseArchive(data).entries) {
    if (!/\.tim$/i.test(entry.name)) continue
    const view = new DataView(data.buffer, data.byteOffset + entry.offset, entry.size)
    const mode = view.getUint32(4, true) & 7
    const pixels = 8 + view.getUint32(8, true)
    const units = view.getUint16(pixels + 8, true)
    out.set(entry.name.replace(/\.tim$/i, '').toLowerCase(), units * (mode === 0 ? 4 : 2))
  }
  return out
}

const byName = async (relPath: string): Promise<Map<TimImage['name'], TimImage>> =>
  new Map((await loadTims(path.join(GAME_DIR, relPath))).map((image) => [image.name, image]))

/** Whether every texel of the sprite's LAST column is drawn (alpha 255). */
const lastColumnOpaque = (image: TimImage): boolean => {
  for (let y = 0; y < image.height; y++) {
    if (image.rgba[(y * image.width + image.width - 1) * 4 + 3] !== 255) return false
  }
  return true
}

for (const relPath of [PMAP, DASH]) {
  test(`every sprite of ${path.basename(relPath)} keeps its padded width`, async () => {
    const stored = storedWidths(relPath)
    const loaded = await byName(relPath)
    expect(loaded.size).toBe(stored.size)
    for (const [name, width] of stored) {
      // exe: library/notes.md, the −1 size sentinel — the library draws the
      // TIM's padded width (dll 0x1000F1DA, 0x10012737), so no column is cut.
      expect(loaded.get(name)?.width, name).toBe(width)
    }
  })
}

test("the world map's four striped masks keep their filler column", async () => {
  const loaded = await byName(PMAP)
  for (const name of ['hog2', 'sau3', 'sau4', 'trot2']) {
    const image = loaded.get(name)
    if (!image) throw new Error(`no ${name} in PMAPTIMS.MAD`)
    // exe: library/notes.md, the −1 size sentinel (0x483B83) — the full opaque
    // filler column these four ship with is drawn, a hairline on the map.
    expect(lastColumnOpaque(image), name).toBe(true)
  }
})

test('every clock digit is drawn 24 wide, its filler column included', async () => {
  const loaded = await byName(DASH)
  for (let digit = 0; digit <= 9; digit++) {
    const image = loaded.get(`timer${digit}`)
    if (!image) throw new Error(`no timer${digit} in dashtims.mad`)
    // exe: library/notes.md, the −1 size sentinel — the ten digits ship 24
    // wide with a solid filler column, and the PC draws all 24.
    expect(image.width, `timer${digit}`).toBe(24)
    expect(lastColumnOpaque(image), `timer${digit}`).toBe(true)
  }
})
