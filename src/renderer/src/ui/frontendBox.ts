// The fold every box the frontend prints in goes through, a title's
// (ui/titleBox.ts) and an item's (ui/itemBox.ts) alike: out of the exe's own
// 1024×820 and onto the 640×480 canvas (`frontend/words-and-boxes.md`, in the
// disasm repo).
//
// The exe keeps a box apart from the printer's ORIGIN, squeezes each to
// pixels on its own and only then adds them (0x43175B..0x4317B4), so each is
// truncated by itself here too.

/** The frontend's 1024×820 squeezed to 640×480 (0x41ADB0, 0x41ADD0). */
const scaleX = (x: number): number => Math.trunc((x * 640) / 1024)
const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

/** The frontend's stretch, 50 pixels (0x4C0C5C) in its own units, which the
 * printers add to the width of a box out of a table (0x4285DC..0x4285F0 for a
 * title, 0x428D03..0x428D37 for an item). */
export const TABLE_STRETCH = 80

/** A box on one line of the frontend, or of the canvas: words are laid across
 * `width` with their top at `y`. */
export interface LineBox {
  x: number
  y: number
  width: number
}

/** `box` and `origin`, both in the frontend's units, as pixels; `stretch` is
 * what the printer adds to the width. */
export function foldBox(box: LineBox, stretch: number, origin: { x: number; y: number }): LineBox {
  return {
    x: scaleX(origin.x) + scaleX(box.x),
    y: scaleY(origin.y) + scaleY(box.y),
    width: scaleX(box.width + stretch)
  }
}
