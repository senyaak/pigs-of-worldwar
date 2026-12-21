// What MULTI-PLAYER SELECT LEVEL is drawn out of, and where: the title on its
// plate, the machine with its six lamps and the marker between the two
// columns, the bracket that rides the list, and the words of both records.
//
// Every place is the exe's (`frontend/level-select-drawing.md` in the disasm
// repo): kind 20's draw arm 0x41E579..0x41E726, its case of the widget pass
// 0x41EFF4..0x41F0D2, and the item boxes of kinds 20 and 21 (0x4C1728).
//
// The machine rides HALF the entrance and everything else the whole of it: the
// draw arm halves the screen's y once and, unlike the kinds before it, never
// doubles it again (0x41BF3E..0x41BF52).

import { feText } from './barScreen'
import type { Font } from './font'
import type { Sprite, SpriteSet } from './sprites'
import { TitledKind, titleBox } from './titleBox'
import { LEVEL_SELECT_TITLE, RowAlign } from '../../../lib/game/levelSelect'
import type { LevelSelect, SelectRow } from '../../../lib/game/levelSelect'
import { Shade } from '../../../lib/game/textShade'

/** The lamps are `FEBMP.MAD`'s entries 49..51, asked for by their whole names:
 * entries 92..94 are called `lit1..3` too, and are another picture (the exe
 * takes its art by entry number, 0x423786..0x4237B5). */
const LAMPS = ['lit1.mgl1', 'lit2.mgl1', 'lit3.mgl1']
const BRACKETS = ['lselpc1a', 'lselpc1b', 'lselpc1c']
const REEL = ['selec00', 'selec01', 'selec02', 'selec03', 'selec04', 'selec05']

export const LEVEL_SELECT_ART = ['pigbkpc1', 'sqname01', 'lselpc', 'lselpc2', ...LAMPS, ...BRACKETS, ...REEL]

/** The frontend's units to pixels, down (0x41ADD0). */
const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

interface Column {
  x: number
  width: number
  /** The top of each row's words. */
  rows: number[]
}

const LAYOUT = {
  /** The title's plate, which rides its own number. */
  plate: { x: 124, y: -12 },
  /** `lselpc`, the machine both columns stand in. */
  machine: { x: 8, y: 53 },
  /** A lamp either side of every item, all but its first eight columns; they
   * are 46 apart and the last is 18 lower (0x41E586..0x41E592). */
  lamps: { left: 101, right: 288, y: 128, pitch: 46, last: 18, cut: 8 },
  /** `lselpc2`, beside the lit item (0x41E635..0x41E6A0). */
  marker: { x: 303, y: 130 },
  /** The bracket and the toothed wheel that ride down the list with its lit
   * row; the wheel is drawn turned over, its right edge on `x`. */
  bracket: { x: 542, y: 138 },
  wheel: { x: 631, y: 108 },
  title: titleBox(TitledKind.LevelSelect),
  /** The item boxes: kind 20's six and kind 21's ten. */
  items: { x: 122, width: 162, rows: [141, 187, 234, 280, 324, 389] } as Column,
  list: { x: 356, width: 162, rows: [150, 175, 200, 227, 252, 278, 303, 329, 355, 381] } as Column
}
export type LevelSelectLayout = typeof LAYOUT
export const levelSelectLayout = (): LevelSelectLayout => structuredClone(LAYOUT)

/** The wheel walks three frames for every row the list's light moves
 * (0x4282D2..0x4282F8, 0x428414..0x42845D). */
export const FRAMES_PER_ROW = 3

/** How far down the list the wheel's frame puts the bracket: 107 hundredths of
 * eight pixels a frame (0x41F00A..0x41F03C). */
const ridden = (frame: number): number => Math.trunc((107 * frame * 8) / 100)

/** The screen as one frame shows it. */
export interface LevelSelectPicture {
  state: LevelSelect
  items: SelectRow[]
  list: SelectRow[]
  /** The entrance and the title's own, in the frontend's units. */
  entrance: number
  title: number
  /** The frames of the six lamps, the bracket and the wheel. */
  lamps: number[]
  bracket: number
  wheel: number
  /** The leave puts the words out at once; the title rides off with its
   * plate (0x4264ED). */
  words: boolean
}

/** Draw `picture`, the lowest piece first: the arm's list is flushed last
 * entry first (0x418489). */
export function drawLevelSelect(
  context: CanvasRenderingContext2D,
  art: SpriteSet,
  fonts: Record<Shade, Font>,
  layout: LevelSelectLayout,
  picture: LevelSelectPicture
): void {
  const whole = scaleY(picture.entrance)
  const half = Math.trunc(whole / 2)
  const titled = scaleY(picture.title)
  const put = (sprite: Sprite, x: number, y: number): void => context.drawImage(sprite.image, x, y)
  /** Source columns `from..to` of a sprite, at (x, y). */
  const slice = (sprite: Sprite, from: number, to: number, x: number, y: number): void =>
    context.drawImage(sprite.image, from, 0, to - from, sprite.height, x, y, to - from, sprite.height)
  const line = (font: Font, text: string, box: { x: number; width: number }, y: number): void =>
    font.draw(context, text, Math.round(box.x + (box.width - font.measure(text)) / 2), y)
  /** A row of record 46 is one line: two spaces (0x4C0DE4), the label, a space
   * (0x4C0DE0) and the value, the value in a colour of its own
   * (0x429A00..0x429AE1), centred whole in the row's box as every row is. A
   * row of record 17 is the label, a space (0x4C0DE0) and the value in one
   * colour, from the box's left edge (0x429B57..0x429BF2, 0x431B90). */
  const column = (rows: SelectRow[], at: Column): void =>
    rows.forEach((row, i) => {
      const y = at.rows[i] + whole
      if (row.value === null) {
        line(fonts[row.shade], feText(row.text), at, y)
        return
      }
      if (row.align === RowAlign.Left) {
        fonts[row.shade].draw(context, `${feText(row.text)} ${feText(row.value.text)}`, at.x, y)
        return
      }
      const label = `  ${feText(row.text)} `
      const value = feText(row.value.text)
      const labelFont = fonts[row.shade]
      const valueFont = fonts[row.value.shade]
      const x = Math.round(at.x + (at.width - labelFont.measure(label) - valueFont.measure(value)) / 2)
      labelFont.draw(context, label, x, y)
      valueFont.draw(context, value, x + labelFont.measure(label), y)
    })

  put(art.get('pigbkpc1'), 0, 0)
  put(art.get('sqname01'), layout.plate.x, layout.plate.y + titled)
  put(art.get('lselpc'), layout.machine.x, layout.machine.y + half)

  const lamps = layout.lamps
  /** How much lower than its place in the pitch a row stands. */
  const sunk = (row: number): number => (row === picture.lamps.length - 1 ? lamps.last : 0)
  const marker = art.get('lselpc2')
  const lit = picture.state.item
  slice(marker, 0, marker.width - 1, layout.marker.x, layout.marker.y + lamps.pitch * lit + sunk(lit) + half)
  picture.lamps.forEach((frame, row) => {
    const lamp = art.get(LAMPS[frame])
    const y = lamps.y + lamps.pitch * row + sunk(row) + half
    slice(lamp, lamps.cut, lamp.width, lamps.left, y)
    slice(lamp, lamps.cut, lamp.width, lamps.right, y)
  })

  // The title's colour is (100, 100, 60), mean 87: the plain atlas.
  line(fonts[Shade.Plain], feText(LEVEL_SELECT_TITLE), layout.title, layout.title.y + titled)
  if (picture.words) column(picture.items, layout.items)

  const down = ridden(picture.wheel) + whole
  const wheel = art.get(REEL[picture.wheel % REEL.length])
  context.save()
  context.translate(layout.wheel.x, layout.wheel.y + down)
  context.scale(-1, 1)
  put(wheel, 0, 0)
  context.restore()
  const bracket = art.get(BRACKETS[picture.bracket])
  slice(bracket, 0, bracket.width - 1, layout.bracket.x, layout.bracket.y + down)

  if (picture.words) column(picture.list, layout.list)
}
