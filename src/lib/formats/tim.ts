// PSX TIM image reader (docs/formats.md). Pure, like the others.
//
// Every texture in this game's MTD archives is a 4-bit CLUT TIM (verified:
// all 120 entries of british.mtd), but 8-bit CLUT decoding is here too since
// it is the same code path with a wider index.

import type { Repaint } from './repaint'

export interface Tim {
  width: number
  height: number
  /** RGBA, 4 bytes per pixel, rows top to bottom as stored in the file. */
  rgba: Uint8Array
  /**
   * The CLUT, one 16-bit word a colour, as stored or as `parseTim` was told to
   * repaint it (the top bit and the word 0x0000 are the file's either way,
   * ./repaint.ts), and the palette INDEX of every texel — kept because the top bit of a colour is meaning,
   * not colour: the PSX's semi-transparency flag. Ground art paints water
   * in translucent colours and land in opaque ones, and that is what the
   * game reads to decide where a pig swims (lib/game/watermask). The
   * decoded rgba above cannot answer for it — it drops the bit.
   */
  palette: Uint16Array
  indices: Uint8Array
}

const MAGIC = 0x10

/**
 * Whether the original counts this texture SEE-THROUGH: whether a palette index
 * one of its texels uses carries the colour word 0x0000, as the file has it.
 * `_d3d.dll` asks that when it registers a TIM and keeps the answer with it
 * (dll 0x100134FC..0x1001350E, 4-bit 0x1001360B; library/notes.md § Sprite TIM
 * transparency). It decides which texels are see-through at all (`parseTim`) and
 * which faces the building sets never draw (lib/game/buildingSets.ts).
 *
 * Black with the semi-transparency bit, 0x8000, is not that word: the bit is
 * dropped only afterwards (dll 0x100136F9).
 */
export function hasKeyColour(tim: Pick<Tim, 'palette' | 'indices'>): boolean {
  const { palette, indices } = tim
  for (const index of indices) {
    if (index < palette.length && palette[index] === 0) return true
  }
  return false
}

/**
 * The palette's words, A1B5G5R5, as RGBA. In a see-through texture (`keyed`,
 * `hasKeyColour`) every black is transparent, the one with the semi-transparency
 * bit too, because the word is rebuilt from r, g and b alone (dll 0x100136F9);
 * in any other texture black is drawn (dll 0x1000E663..0x1000E681;
 * library/notes.md § Sprite TIM transparency).
 */
function decodePalette(palette: Tim['palette'], keyed: boolean): Uint8Array {
  const colors = new Uint8Array(palette.length * 4)
  palette.forEach((color, i) => {
    const r = color & 0x1f
    const g = (color >> 5) & 0x1f
    const b = (color >> 10) & 0x1f
    colors[i * 4] = (r << 3) | (r >> 2)
    colors[i * 4 + 1] = (g << 3) | (g >> 2)
    colors[i * 4 + 2] = (b << 3) | (b >> 2)
    colors[i * 4 + 3] = keyed && (color & 0x7fff) === 0 ? 0 : 255
  })
  return colors
}

/** `repaint` is what a battle does to the art of its map and its pigs before it
 * is a texture (./repaint.ts); without one the file's own colours come out. */
export function parseTim(data: Uint8Array, repaint?: Repaint): Tim {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (view.getUint32(0, true) !== MAGIC) throw new Error('not a TIM: bad magic')
  const flags = view.getUint32(4, true)
  const mode = flags & 7
  if (mode !== 0 && mode !== 1) throw new Error(`unsupported TIM mode ${mode} (only 4/8-bit CLUT)`)
  if ((flags & 8) === 0) throw new Error('CLUT-mode TIM without a CLUT block')

  // CLUT block: u32 block length, u16 vram x/y, u16 colors, u16 clut count,
  // then the colors. Only the first CLUT is used.
  let offset = 8
  const clutLength = view.getUint32(offset, true)
  const clutColors = view.getUint16(offset + 8, true)
  const stored = new Uint16Array(clutColors)
  for (let i = 0; i < clutColors; i++) stored[i] = view.getUint16(offset + 12 + i * 2, true)
  // Before the see-through test and before the bit is dropped (dll 0x10013059
  // ahead of 0x100134FC and 0x100136F9): 0x8000 is a colour by then.
  const palette = repaint === undefined ? stored : repaint(stored)
  offset += clutLength

  // Pixel block: u32 block length, u16 vram x/y, u16 width in 16-bit units,
  // u16 height. 4-bit mode packs 4 pixels per unit, low nibble first.
  const width16 = view.getUint16(offset + 8, true)
  const height = view.getUint16(offset + 10, true)
  const width = mode === 0 ? width16 * 4 : width16 * 2
  const indices = new Uint8Array(width * height)
  const pixels = offset + 12
  for (let i = 0; i < width * height; i++) {
    const byte = data[pixels + (mode === 0 ? i >> 1 : i)]
    indices[i] = mode === 0 ? (i % 2 === 0 ? byte & 0xf : byte >> 4) : byte
  }

  const colors = decodePalette(palette, hasKeyColour({ palette, indices }))
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < indices.length; i++) {
    rgba.set(colors.subarray(indices[i] * 4, indices[i] * 4 + 4), i * 4)
  }
  return { width, height, rgba, palette, indices }
}
