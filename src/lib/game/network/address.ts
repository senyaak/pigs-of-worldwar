// NETWORK: CONNECT's address entry: ENTER TARGET IP ADDRESS, what it takes and
// what ENTER makes of it (`frontend/network-connect.md` § The address entry, in
// the disasm repo; 0x42E660, read whole to 0x42E79A).
//
// - Only `0`..`9`, `.`, ENTER and BACKSPACE reach the entry; the window shuts
//   every other key out while it is open (0x47EC0A..0x47EC15,
//   0x47EF4A..0x47EF87).
// - With more than 30 characters in the field it takes nothing at all, ENTER
//   and BACKSPACE included (0x42E663..0x42E675): the exe's own defect, built as
//   it is (docs/facts/exe-fixes.md).
// - ENTER on an empty field searches 10.11.11.116 (0x42E99A), a fixed address,
//   and only once more than 500 ms have passed since the entry opened
//   (0x42E70C..0x42E733): the ENTER that opened it is not taken.
//
// Pure: a field and a key in, a field and what came of it out.

/** The characters the window hands the entry, as WM_CHAR delivers them. */
export const ENTER_CHAR = '\r'
export const BACKSPACE_CHAR = '\b'

/** A character the entry is handed: a digit, `.`, ENTER or BACKSPACE. */
export const takesChar = (char: string): boolean =>
  char === ENTER_CHAR || char === BACKSPACE_CHAR || char === '.' || (char >= '0' && char <= '9')

/** More than this many characters and the field takes no key (0x42E663..0x42E675). */
export const MOST_TAKEN = 30

/** What an empty field searches (0x4C0E9C, handed on at 0x42E99A). */
export const EMPTY_SEARCH = '10.11.11.116'

/** How long after the entry opens an empty field is still ignored, in ms
 * (`timeGetTime`, 0x42E70C..0x42E733). */
export const EMPTY_WAIT_MS = 500

export interface AddressEntry {
  /** What is typed, the buffer 0x51ABD0; it starts empty every visit
   * (0x42D415..0x42D434). */
  readonly text: string
  /** When the entry opened, in ms on the same clock `now` is read from
   * (`[0x51AC20]`, 0x42E94F). */
  readonly openedAt: number
}

/** What a key did to the entry. */
export enum Typed {
  /** Nothing: the field is full, or an empty field's ENTER came too soon. */
  Ignored,
  /** A character was added or removed. */
  Changed,
  /** ENTER on an address that is not four numbers 0..255: sound 21 at 100
   * (0x42E739..0x42E73D). */
  Refused,
  /** BACKSPACE on an empty field: the entry closes (0x42E766..0x42E78D). */
  Closed,
  /** ENTER on a good address, or on an empty one in time: the address is
   * confirmed and the connection made (0x42E749..0x42E75A). */
  Confirmed
}

export const openEntry = (now: number): AddressEntry => ({ text: '', openedAt: now })

/** SELECT with the entry already open, which only the pad can give: the entry
 * is opened again, its clock from now and the address typed kept
 * (0x42E92A..0x42E94F; `frontend/pad-menu-poll.md` § The pad past the two
 * network locks). */
export const reopenEntry = (entry: AddressEntry, now: number): AddressEntry => ({ ...entry, openedAt: now })

/**
 * The four numbers ENTER reads, `strtol` in base 10 (0x42E6D4..0x42E70A):
 * each must have digits and lie in 0..255, and each of the first three must be
 * followed by `.`; what follows the fourth is not read. Only digits and dots
 * can be typed, so `strtol`'s blanks and signs never arise.
 */
export function goodAddress(text: string): boolean {
  let at = 0
  for (let number = 0; number < 4; number++) {
    const start = at
    while (at < text.length && text[at] >= '0' && text[at] <= '9') at++
    if (at === start) return false
    if (Number(text.slice(start, at)) > 255) return false
    if (number < 3) {
      if (text[at] !== '.') return false
      at++
    }
  }
  return true
}

/** One character handed to the entry, `now` in ms. */
export function typeAddress(entry: AddressEntry, char: string, now: number): { entry: AddressEntry; typed: Typed } {
  if (entry.text.length > MOST_TAKEN) return { entry, typed: Typed.Ignored }
  if (char === BACKSPACE_CHAR) {
    if (entry.text === '') return { entry, typed: Typed.Closed }
    return { entry: { ...entry, text: entry.text.slice(0, -1) }, typed: Typed.Changed }
  }
  if (char === ENTER_CHAR) {
    if (entry.text === '') {
      return { entry, typed: now - entry.openedAt > EMPTY_WAIT_MS ? Typed.Confirmed : Typed.Ignored }
    }
    return { entry, typed: goodAddress(entry.text) ? Typed.Confirmed : Typed.Refused }
  }
  if (!takesChar(char)) return { entry, typed: Typed.Ignored }
  return { entry: { ...entry, text: entry.text + char }, typed: Typed.Changed }
}

/** The address a confirmed entry hands the connection: the typed one, or the
 * fixed one when it is empty (0x42E970..0x42E9A0). */
export const searchedAddress = (entry: AddressEntry): string => (entry.text === '' ? EMPTY_SEARCH : entry.text)
