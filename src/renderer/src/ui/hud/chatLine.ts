// The network battle's chat line on the screen (`frontend/network-chat.md`
// § The battle: typing, the draw, in the disasm repo): in the battle's big
// letters, white as they ship, centred across the view, the TOP of the letters
// on its middle line (0x45B838..0x45B885). It is one line however long: past
// the view's width both ends run off it.

import type { Font } from '../font'

/** Where the line's top stands, in the 480 the screen is laid out in. */
export const CHAT_LINE_Y = 240

/** Draw it across a view `viewWidth` units wide; a centred line starts half
 * its width, toward zero, left of the middle (alignment 4). */
export function drawChatLine(context: CanvasRenderingContext2D, font: Font, text: string, viewWidth: number): void {
  font.draw(context, text, Math.round(viewWidth / 2) - Math.trunc(font.measure(text) / 2), CHAT_LINE_Y)
}
