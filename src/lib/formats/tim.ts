// PSX TIM image reader (docs/formats.md). Pure, like the others.
//
// Every texture in this game's MTD archives is a 4-bit CLUT TIM (verified:
// all 120 entries of british.mtd), but 8-bit CLUT decoding is here too since
// it is the same code path with a wider index.

export interface Tim {
  width: number
  height: number
  /** RGBA, 4 bytes per pixel, rows top to bottom as stored in the file. */
  rgba: Uint8Array
  /**
   * The CLUT exactly as stored, one 16-bit word a colour, and the palette
   * INDEX of every texel — kept because the top bit of a colour is meaning,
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
 * one of its texels uses carries the colour 0 once the semi-transparency bit
 * (0x8000) is taken off. It is what `_d3d.dll`'s page fitter asks of a TIM and
 * keeps with it (dll 0x100134FC..0x1001350E, objects/prop-texturing.md; the
 * same test is `objects/prop-keyed-faces.py`'s), and what decides which faces
 * the building sets never draw (lib/game/buildingSets.ts).
 *
 * Not the decoded alpha above, which keeps 0x8000 — black with the bit set —
 * opaque.
 */
export function hasKeyColour(tim: Pick<Tim, 'palette' | 'indices'>): boolean {
  const { palette, indices } = tim
  for (const index of indices) {
    if (index < palette.length && (palette[index] & 0x7fff) === 0) return true
  }
  return false
}

export function parseTim(data: Uint8Array): Tim {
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
  const palette = new Uint8Array(clutColors * 4)
  const clut = new Uint16Array(clutColors)
  for (let i = 0; i < clutColors; i++) {
    const color = view.getUint16(offset + 12 + i * 2, true)
    clut[i] = color
    // A1B5G5R5; pure zero is fully transparent.
    const r = color & 0x1f
    const g = (color >> 5) & 0x1f
    const b = (color >> 10) & 0x1f
    palette[i * 4] = (r << 3) | (r >> 2)
    palette[i * 4 + 1] = (g << 3) | (g >> 2)
    palette[i * 4 + 2] = (b << 3) | (b >> 2)
    palette[i * 4 + 3] = color === 0 ? 0 : 255
  }
  offset += clutLength

  // Pixel block: u32 block length, u16 vram x/y, u16 width in 16-bit units,
  // u16 height. 4-bit mode packs 4 pixels per unit, low nibble first.
  const width16 = view.getUint16(offset + 8, true)
  const height = view.getUint16(offset + 10, true)
  const width = mode === 0 ? width16 * 4 : width16 * 2
  const rgba = new Uint8Array(width * height * 4)
  const indices = new Uint8Array(width * height)
  const pixels = offset + 12
  for (let i = 0; i < width * height; i++) {
    const byte = data[pixels + (mode === 0 ? i >> 1 : i)]
    const index = mode === 0 ? (i % 2 === 0 ? byte & 0xf : byte >> 4) : byte
    indices[i] = index
    rgba.set(palette.subarray(index * 4, index * 4 + 4), i * 4)
  }
  return { width, height, rgba, palette: clut, indices }
}
