// The network battle's chat line on the screen (`frontend/network-chat.md`
// § The battle: typing, the draw, in the disasm repo): in the battle's big
// letters, white as they ship, centred on the point (320, 240) with the TOP of
// the letters on it (0x45B838..0x45B885). It is one line however long: past
// the view's width both ends run off it.
//
// The exe writes that point outright, where its other centred text takes the
// screen's own middle: at 800x600 and 1024x768 the line stands left of the
// middle and above it (docs/facts/exe-fixes.md).

import type { Font } from '../font'

/** The middle of the line and the top of its letters, in pixels at every Display
 * Mode (0x45B840, 0x45B838). */
export const CHAT_LINE = { x: 320, y: 240 }

/** Draw it; a centred line starts half its width, toward zero, left of its
 * middle (alignment 4). */
export function drawChatLine(context: CanvasRenderingContext2D, font: Font, text: string): void {
  font.draw(context, text, CHAT_LINE.x - Math.trunc(font.measure(text) / 2), CHAT_LINE.y)
}
