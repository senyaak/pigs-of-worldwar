// THE BATTLE'S CHAT LINE: Page Up opens it in the middle of the screen while
// another player's turn is on (`frontend/network-chat.md` § The battle: Page Up
// opens a line and § The battle: typing, in the disasm repo).
//
// RETURN shuts it and the message goes nowhere: the test before the send asks
// a pointer every way out of the front end clears (0x497ADC, 0x42EDDC), and a
// chat message that did reach a battle is dropped (0x46106D). It is a defect
// of the exe, built as it is (docs/facts/exe-fixes.md).
//
// Pure: the line and what was pressed or typed in, the line out.

/** The line: what is typed while it is open, null while it is shut. Shutting
 * it throws the text away, so there is nothing to keep (0x497AC0). */
export type BattleLine = string | null
export const SHUT: BattleLine = null

/** The most it holds (`cmp al, 0x7B; jb`, 0x497A56). */
export const BATTLE_LINE_MOST = 123

/** The characters it takes, the list 0x4D1A98: letters, digits, the marks a
 * keyboard has but `/ ^ _ { | } ~` and the grave accent, the space, the tab
 * the list is written with, and the accented capitals of Latin-1. */
const TAKEN = new Set(
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' +
    '!"#$%&\'()*+,-.\\:;<=>?[]@ \t' +
    '¡¿ÀÁÂÃÄÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜß'
)

/** Page Up, a fresh press, while the turn is not this machine's: the line
 * opens empty, or shuts and its text goes (0x490293, 0x4902BA). */
export const pageUp = (line: BattleLine): BattleLine => (line === null ? '' : SHUT)

/** A character the window hands on (0x47EF9A..0x47F03C). A shut line takes
 * none. */
export function typeBattleLine(line: BattleLine, char: string): BattleLine {
  if (line === null) return line
  // BACKSPACE takes the last character, and does nothing on an empty line
  // (0x497A90).
  if (char === '\b') return line.slice(0, -1)
  // RETURN shuts the line, whatever it holds, and sends nothing
  // (0x497AD0..0x497B38).
  if (char === '\r') return SHUT
  if (!TAKEN.has(char) || line.length >= BATTLE_LINE_MOST) return line
  return line + char
}

/** What is printed while it is open: the text as it was typed, no capitals
 * made of it, and `...` after it (0x45B80A..0x45B875). */
export const battleLineShown = (line: BattleLine): string | null => (line === null ? null : `${line}...`)
