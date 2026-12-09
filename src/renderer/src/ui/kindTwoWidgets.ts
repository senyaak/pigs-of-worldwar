// KIND 2's WIDGET PASS — the case of 0x41E780 that only kind 2 reaches,
// 0x41E7CD to its `ret 4` at 0x41EC52, read piece by piece in
// `frontend/select-team-machinery.md` (disasm repo). The kind's own arm
// (ui/kindTwo.ts) draws the furniture; this draws what rides over it:
//
// - the RIGHT-HAND GROUP on `[0x512CDC]` — the info shelf, held shut on
//   `info1`; the YES/NO box, folded on `yesno01`; and the two pipes,
//   `mainbar0` beside the console and `mainbar1` hanging from the ceiling —
//   every x the group's offset plus a literal, and no y offset at all;
// - the three SELECTION pieces on twice the console's travel — the army
//   plate, the lamp, and the `select` frame round the lit name.
//
// The widget pass runs before the arm and the flush walks the draw list from
// its LAST entry down (0x418489), so these land over the furniture, and
// within the pass the last blit lies lowest: `drawWidgets` paints in that
// order, the `select` frame first and the info shelf last.

import type { Sprite, SpriteSet } from './sprites'

/** What this pass blits, beyond what the arm already loads. */
export const WIDGET_ART = ['info1', 'yesno01', 'mainbar0', 'mainbar1', 'select']

/**
 * Where each piece sits at rest, with the global 50 already taken off and the
 * pass's `+ 7` folded in (0x41E7ED). Source columns and rows are the arm's own
 * crops of the art.
 */
export const WIDGET_LAYOUT = {
  /** `info1` in three pieces: columns 0..170 at x, column 170..172 repeated
   * 25 times from `repeat`, columns 170..end at `tail` (0x41E834..0x41E903). */
  info: { x: 325, y: 98, seam: 170, repeat: 495, tail: 545, times: 25 },
  /** `yesno01`, whole (0x41E927). */
  yesno: { x: 237, y: 345 },
  /** `mainbar0`: rows 0..160 at (x, y); columns 35..end at (`edge`, y); rows
   * 100..160 again at (x, `lowerY`) (0x41E982, 0x41E9D9, 0x41EA32). */
  mainbar0: { x: 269, y: 130, rows: 160, edge: 316, edgeFrom: 35, lowerY: 290, lowerFrom: 100 },
  /** `mainbar1`: rows 0..39 at (x, y), and its rows 0..2 blitted down from
   * y 0 every two pixels while under 74 — 37 times (0x41EA83, 0x41EACD). */
  mainbar1: { x: 615, y: 72, rows: 39, rod: 2, rodTo: 74 },
  /** The plate, the lamp, and the `select` frame in two pieces — columns
   * 0..90 at `x`, columns 30..end at `rightX` — at their row-0 y's
   * (0x41EB62, 0x41EB25, 0x41EBD9, 0x41EC40). */
  emblem: { x: 298, y: 170 },
  lamp: { x: 537, y: 202 },
  select: { x: 362, y: 186, cut: 90, rightX: 422, rightFrom: 30 }
}

export type WidgetLayout = typeof WIDGET_LAYOUT

export const cloneWidgetLayout = (): WidgetLayout => ({
  info: { ...WIDGET_LAYOUT.info },
  yesno: { ...WIDGET_LAYOUT.yesno },
  mainbar0: { ...WIDGET_LAYOUT.mainbar0 },
  mainbar1: { ...WIDGET_LAYOUT.mainbar1 },
  emblem: { ...WIDGET_LAYOUT.emblem },
  lamp: { ...WIDGET_LAYOUT.lamp },
  select: { ...WIDGET_LAYOUT.select }
})

/** What moves the pass's pieces this frame, in pixels. */
export interface WidgetPlaces {
  /** `scaleX([0x512CDC])`, the right-hand group's push to the right. */
  group: number
  /** `2·(scaleY(4·reel frame) + scaleY(E))`, the selection pieces' drop. */
  selection: number
  /** `selec00..05`, the army plate on the reel. */
  emblem: string
  /** `lit1..3`, the lamp. */
  lamp: string
}

/** Rows `top..bottom` and columns `left..right` of a sprite, 1:1 at (x, y). */
const crop = (
  context: CanvasRenderingContext2D,
  s: Sprite,
  left: number,
  top: number,
  right: number,
  bottom: number,
  x: number,
  y: number
): void => {
  context.drawImage(s.image, left, top, right - left, bottom - top, x, y, right - left, bottom - top)
}

/** The pass, lowest piece first. */
export function drawWidgets(
  context: CanvasRenderingContext2D,
  art: SpriteSet,
  layout: WidgetLayout,
  at: WidgetPlaces
): void {
  const select = art.get('select')
  const frame = layout.select
  crop(context, select, frame.rightFrom, 0, select.width, select.height, frame.rightX, frame.y + at.selection)
  crop(context, select, 0, 0, frame.cut, select.height, frame.x, frame.y + at.selection)
  context.drawImage(art.get(at.emblem).image, layout.emblem.x, layout.emblem.y + at.selection)
  context.drawImage(art.get(at.lamp).image, layout.lamp.x, layout.lamp.y + at.selection)

  const bar1 = art.get('mainbar1')
  const rod = layout.mainbar1
  const rods: number[] = []
  for (let y = 0; y < rod.rodTo; y += rod.rod) rods.push(y)
  for (const y of rods.reverse()) crop(context, bar1, 0, 0, bar1.width, rod.rod, rod.x + at.group, y)
  crop(context, bar1, 0, 0, bar1.width, rod.rows, rod.x + at.group, rod.y)

  const bar0 = art.get('mainbar0')
  const pipe = layout.mainbar0
  crop(context, bar0, 0, pipe.lowerFrom, bar0.width, pipe.rows, pipe.x + at.group, pipe.lowerY)
  crop(context, bar0, pipe.edgeFrom, 0, bar0.width, bar0.height, pipe.edge + at.group, pipe.y)
  crop(context, bar0, 0, 0, bar0.width, pipe.rows, pipe.x + at.group, pipe.y)

  context.drawImage(art.get('yesno01').image, layout.yesno.x + at.group, layout.yesno.y)

  const info = art.get('info1')
  const shelf = layout.info
  crop(context, info, shelf.seam, 0, info.width, info.height, shelf.tail + at.group, shelf.y)
  for (let i = shelf.times - 1; i >= 0; i--) {
    crop(context, info, shelf.seam, 0, shelf.seam + 2, info.height, shelf.repeat + 2 * i + at.group, shelf.y)
  }
  crop(context, info, 0, 0, shelf.seam, info.height, shelf.x + at.group, shelf.y)
}
