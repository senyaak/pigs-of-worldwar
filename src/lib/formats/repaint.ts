// A texture's palette changed before the texture is made: what the drawing
// library does to a map's own art and to the pigs' (`library/palette-colour.md`
// in the disasm repo). Pure integers on the file's 5-bit channels, as the
// library works, so the result is its colours and not near them. Which change a
// map wears is the mission record's (lib/game/missionColours.ts).
//
// `[exe]` `_d3d.dll`, a model's texture 0x10013059..0x100133FC, a ground one
// 0x100077F8..0x10007B62: the same three steps in the same order.

/** One channel of a colour word, 0..31. */
type Channel = number

/** What a mission record says about colour: its dwords +4, +8 and +0xC and the
 * three bytes at +0x10. */
export interface PaletteChange {
  /** Steps of 1 each channel goes towards the colour's own mean (`+4`): 0 or 2
   * in every shipped record. */
  readonly towardsGrey: number
  /** What the record adds to every channel (`+8`), on top of `LIGHTER`. */
  readonly lighter: number
  /** The one colour everything is pulled over to, by `percent` (`+0xC`, `+0x10`);
   * null where the record's percentage is 0. */
  readonly tint: { readonly percent: number; readonly colour: readonly [Channel, Channel, Channel] } | null
}

/** A palette in, the palette to draw with out. */
export type Repaint = (palette: Uint16Array) => Uint16Array

const CHANNEL_MAX = 31
/** Bit 15, the semi-transparency flag, which no step touches (dll 0x10013088,
 * 0x100131DB, 0x100132A1). */
const FLAG = 0x8000
/** Added to every channel on every map (`[0x10022058]`, dll 0x10013181). */
export const LIGHTER = 3
/** Added to each byte of the tint (`[0x1002205C]`, dll 0x100132D5). */
const TINT_BASE = 8
/** A model's texture changes in its first colours only (`cmp ecx, 20h` over
 * words, dll 0x1001316D). */
export const MODEL_COLOURS = 16

const cut = (channel: number): Channel => Math.max(0, Math.min(CHANNEL_MAX, channel))

type Rgb = readonly [Channel, Channel, Channel]

const mean = ([r, g, b]: Rgb): Channel => Math.trunc((r + g + b) / 3)

const each = (colour: Rgb, change: (channel: Channel, at: 0 | 1 | 2) => Channel): Rgb => {
  const made: Rgb = [change(colour[0], 0), change(colour[1], 1), change(colour[2], 2)]
  // A colour that comes out of a step all 0 gets red 1, so nothing turns into
  // the transparent word (dll 0x1001313D, 0x10013220, 0x100133BE).
  return made.every((channel) => channel === 0) ? [1, 0, 0] : made
}

/** One colour through the three steps. */
function repainted(word: number, { towardsGrey, lighter, tint }: PaletteChange): number {
  let colour: Rgb = [word & CHANNEL_MAX, (word >> 5) & CHANNEL_MAX, (word >> 10) & CHANNEL_MAX]
  if (towardsGrey !== 0) {
    const grey = mean(colour)
    colour = each(colour, (channel) => {
      const away = channel - grey
      return grey + Math.sign(away) * Math.max(0, Math.abs(away) - towardsGrey)
    })
  }
  const added = lighter + LIGHTER
  if (added !== 0) colour = each(colour, (channel) => cut(channel + added))
  if (tint !== null) {
    const grey = mean(colour)
    colour = each(colour, (channel, at) => {
      const pulled = Math.min(CHANNEL_MAX, ((tint.colour[at] + TINT_BASE) * grey) >> 4)
      return Math.trunc((tint.percent * pulled + (100 - tint.percent) * channel) / 100)
    })
  }
  const [r, g, b] = colour
  return (word & FLAG) | (b << 10) | (g << 5) | r
}

/** The first `count` colours changed. The word 0x0000 stays: it is the
 * transparent one (dll 0x10013078, 0x100131A8, 0x10013285). Black with the
 * flag, 0x8000, is a colour like any other. */
const repaint = (palette: Uint16Array, change: PaletteChange, count: number): Uint16Array =>
  palette.map((word, at) => (word === 0 || at >= count ? word : repainted(word, change)))

/** The change as a model's texture takes it: a map's models, a pig's skin, face,
 * hat or weapon. */
export const modelRepaint =
  (change: PaletteChange): Repaint =>
  (palette) =>
    repaint(palette, change, MODEL_COLOURS)

/** …and as a ground texture does, whole (dll 0x100078D6, 0x100079BD, 0x10007B5C). */
export const groundRepaint =
  (change: PaletteChange): Repaint =>
  (palette) =>
    repaint(palette, change, palette.length)
