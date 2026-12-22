// NETWORK: PLAYERS's typed line, the chat line 0x42ECF0 read whole to
// 0x42EDA7 (`frontend/network-lobby.md` § The keys on record 49, in the disasm
// repo).
//
// - The window hands the line a letter, a space, `, . ? '`, BACKSPACE, ENTER or
//   ESC (0x47EE9F..0x47EF37); anything else, digits included, does nothing.
// - ESC goes back (0x42ED3B..0x42ED45); BACKSPACE deletes, and on an empty line
//   goes back (0x42ED92..0x42EDA0); any other character is added up to 106
//   (0x42ED26..0x42ED31).
// - ENTER sends a non-empty line and clears it, and does nothing on an empty
//   one (0x42ED4D..0x42ED8A). Where it goes is the session's
//   (ui/network/session.ts, `chat`).
//
// Pure: a line and a character in, a line and what came of it out.

/** The most the line holds (0x42ED26..0x42ED31). */
export const LINE_MOST = 106

/** A character the window hands the line. */
export const chatTakes = (char: string): boolean =>
  /^[A-Za-z ,.?']$/.test(char) || char === '\b' || char === '\r' || char === '\u001b'

export enum LineTyped {
  /** Nothing changed. */
  Kept,
  Changed,
  /** The line is sent, and the next one starts empty. */
  Sent,
  /** Back to the record NETWORK: PLAYERS was entered from. */
  Back
}

export function typeLine(line: string, char: string): { line: string; typed: LineTyped } {
  if (char === '\u001b') return { line, typed: LineTyped.Back }
  if (char === '\b') return line === '' ? { line, typed: LineTyped.Back } : { line: line.slice(0, -1), typed: LineTyped.Changed }
  if (char === '\r') return line === '' ? { line, typed: LineTyped.Kept } : { line: '', typed: LineTyped.Sent }
  if (!chatTakes(char) || line.length >= LINE_MOST) return { line, typed: LineTyped.Kept }
  return { line: line + char, typed: LineTyped.Changed }
}
