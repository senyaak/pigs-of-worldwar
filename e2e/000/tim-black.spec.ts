// PHASE 000 (formats) — the black with the semi-transparency bit, 0x8000, in the
// art the game ships: gone from the four sprites that also use the colour
// 0x0000, drawn everywhere else.
//
// `_d3d.dll` asks a TIM for a texel of 0x0000 before it drops the bit, and only
// a texture that has one shows nothing where its colours are 0
// (library/notes.md § Sprite TIM transparency, dll 0x100134FC, 0x100136F9,
// 0x1000E663..0x1000E681). The rule itself is unit/tim.spec.ts's; this is the
// files. No app, only the installation.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseTim } from '../../src/lib/formats/tim'

const DASH = 'Language/Tims/dashtims.mad'
const MENU = 'Language/Tims/FACETIMS.MAD'

/** The alphas an entry's texels of 0x8000 come out with, one texel each. */
function blackAlphas(archive: string, entry: string): number[] {
  const data = readFileSync(path.join(GAME_DIR, archive))
  const found = parseArchive(data).entries.find(({ name }) => name.toLowerCase() === `${entry}.tim`)
  if (!found) throw new Error(`no ${entry}.tim in ${archive}`)
  const { palette, indices, rgba } = parseTim(data.subarray(found.offset, found.offset + found.size))
  const alphas: number[] = []
  indices.forEach((index, i) => {
    if (palette[index] === 0x8000) alphas.push(rgba[i * 4 + 3])
  })
  return alphas
}

test('the lens, the weapon slot, a gauge tile and the menu crosshair lose their 0x8000 black', () => {
  // measured: library/black-with-bit.py — the four that use 0x0000 too, and how
  // many texels of 0x8000 each has.
  for (const [archive, entry, texels] of [
    [DASH, 'pcpie4', 43],
    [DASH, 'ang2', 256],
    [DASH, 'newpow6', 1],
    [MENU, 'croshair', 1]
  ] as const) {
    expect(blackAlphas(archive, entry), entry).toEqual(new Array(texels).fill(0))
  }
})

test("the clock's digits and the maps' models keep theirs: no holes", () => {
  // measured: library/black-with-bit.py — none of these uses 0x0000.
  for (const [archive, entry, texels] of [
    [DASH, 'timer0', 17],
    [DASH, 'timer6', 27],
    ['Maps/CAMP.MTD', 'z-fin1', 305],
    ['Maps/CAMP.MTD', 'crate1a', 1],
    ['Maps/BAY.MTD', 'l-front2', 336],
    ['Maps/SNAKE.MTD', 'am-side3', 268]
  ] as const) {
    expect(blackAlphas(archive, entry), entry).toEqual(new Array(texels).fill(255))
  }
})
