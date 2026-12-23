// PHASE 000 (formats) — which texels of a TIM are see-through.
//
// `_d3d.dll` asks a TIM ONE question before it drops the semi-transparency bit:
// does a texel use the colour word 0x0000 (dll 0x100134FC, 0x1001360B)? Its
// answer is the texture's flag. Only then is each colour rebuilt from r, g and b
// (dll 0x100136F9), which makes 0x8000, black with the bit, 0x0000 too; and a
// colour 0 is left see-through only in a texture with the flag, black in any
// other (dll 0x1000E663..0x1000E681). library/notes.md § Sprite TIM transparency.

import { test, expect } from '@playwright/test'

import { hasKeyColour, parseTim } from '../src/lib/formats/tim'
import type { Tim } from '../src/lib/formats/tim'

const NOTHING = 0x0000
const BLACK_WITH_BIT = 0x8000
const GREY = 0x4210
const GREY_WITH_BIT = 0xc210

/** Colours in a palette of each TIM mode (docs/formats.md § Textures). */
const COLOURS = { 4: 16, 8: 256 } as const
type Bits = keyof typeof COLOURS

/** A TIM of one row of four texels, painted in `texels`, colour words out of
 * `colours`; the palette's other entries are grey. */
function tim(bits: Bits, colours: readonly number[], texels: readonly [number, number, number, number]): Tim {
  const count = COLOURS[bits]
  const clut = 12 + count * 2
  const data = new Uint8Array(8 + clut + 12 + (bits === 4 ? 2 : 4))
  const view = new DataView(data.buffer)
  view.setUint32(0, 0x10, true)
  view.setUint32(4, bits === 4 ? 8 : 9, true)
  view.setUint32(8, clut, true)
  view.setUint16(16, count, true)
  view.setUint16(18, 1, true)
  for (let i = 0; i < count; i++) view.setUint16(20 + i * 2, colours[i] ?? GREY, true)
  const pixels = 8 + clut
  view.setUint32(pixels, data.length - pixels, true)
  view.setUint16(pixels + 8, bits === 4 ? 1 : 2, true)
  view.setUint16(pixels + 10, 1, true)
  const [a, b, c, d] = texels
  data.set(bits === 4 ? [a | (b << 4), c | (d << 4)] : texels, pixels + 12)
  return parseTim(data)
}

const alphas = ({ rgba }: Tim): number[] => [3, 7, 11, 15].map((at) => rgba[at])

for (const bits of [4, 8] as const) {
  test(`a ${bits}-bit texture that uses the colour 0: its texels of 0x8000 are see-through as well`, { tag: '@nodata' }, () => {
    const art = tim(bits, [NOTHING, BLACK_WITH_BIT, GREY, GREY_WITH_BIT], [0, 1, 2, 3])
    // exe: library/notes.md, dll 0x100136F9 — the bit is dropped, so 0x8000 is 0;
    // 0x1000E66B — and a 0 stays see-through in a texture with the flag. Any
    // other colour is opaque, its bit or none (0x1000E67E).
    expect(alphas(art)).toEqual([0, 0, 255, 255])
    expect(hasKeyColour(art)).toBe(true)
  })

  test(`a ${bits}-bit texture that uses no colour 0: its texels of 0x8000 are drawn black`, { tag: '@nodata' }, () => {
    // The palette holds a 0, and no texel uses it.
    const art = tim(bits, [NOTHING, BLACK_WITH_BIT, GREY], [1, 2, 1, 2])
    // exe: library/notes.md, dll 0x100134FC (8-bit), 0x1001360B (4-bit) — the
    // flag asks the word as the file has it, the bit still on, and only of a
    // colour in use; 0x1000E66F, 0x1000E67E — without it a colour 0 is opaque.
    expect(alphas(art)).toEqual([255, 255, 255, 255])
    expect([...art.rgba.subarray(0, 3)]).toEqual([0, 0, 0])
    expect(hasKeyColour(art)).toBe(false)
  })
}
