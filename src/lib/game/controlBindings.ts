// THE CONTROL BINDINGS — sixteen key words and sixteen pad words, what each
// holds before the player changes anything, and the two stores CONTROLLER
// SETUP writes them through (`frontend/control-bindings.md`,
// `frontend/controller-setup.md`).
//
// A key word holds a DirectInput scan code, a pad word a mask of buttons;
// word `i` gives bit `1 << i` of the input word. What each word is to a
// battle is `input/bindings.ts` (`WORD_ACTIONS`); the pad's masks work the menus
// (`menuPad.ts`) and a battle (`battlePad.ts`).
//
// Pure: state in, state out. The renderer keeps the one live copy
// (`input/bindings.ts`), the exe's globals 0x5208D8 and 0x5208F8.

/** A DirectInput scan code, what a key word holds (0x42E177: the index of
 * the key-state byte). */
export type ScanCode = number
/** A mask of pad buttons, bit `n` button `n` (0x44CA30..0x44CA3C). */
export type ButtonMask = number
/** The input word a controller hands on: word `i`'s bit is `1 << i`. */
export type InputWord = number
/** A row of the screen, 0..11 from the top. */
export type BindingRow = number
/** A binding word, 0..15: the bit `1 << word` of the input word. */
export type BindingWord = number
/** An index into `fetext`. */
export type FetextIndex = number

/** Sixteen words a side (0x5208D8 .. 0x5208F7, 0x5208F8 .. 0x520917). */
export const WORDS = 16

/**
 * The keys before anything is rebound — the globals 0x482340 writes on the
 * frontend's cold entry (0x482345..0x4823C9): the arrows, BACKSPACE, SPACE,
 * RIGHT SHIFT, RETURN, RIGHT CTRL, KEYPAD 7, PAGE DOWN, PAGE UP, KEYPAD /,
 * KEYPAD *, ESC and KEYPAD ., by word.
 */
export const KEY_DEFAULTS: readonly ScanCode[] = [
  0xc8, 0xd0, 0xcb, 0xcd, 0x0e, 0x39, 0x36, 0x1c, 0x9d, 0x47, 0xd1, 0xc9, 0xb5, 0x37, 0x01, 0x53
]

/**
 * The pad before anything is rebound — the same routine's masks
 * (0x4823D2..0x482432). Words 0..3 are never written there and never read
 * for play: walking and turning are the stick's.
 */
export const PAD_DEFAULTS: readonly ButtonMask[] = [
  0, 0, 0, 0, 0x0010, 0x0001, 0x0008, 0x0002, 0x0040, 0x0080, 0x0004, 0x0020, 0x0400, 0x0800, 0x0100, 0x0200
]

/**
 * The pad as the controller's own class sets it (0x45DD90..0x45DDFC): the same
 * masks with words 14 and 15 the other way round (0x45DDD8, 0x45DDE1 against
 * 0x482417, 0x482420), a defect of the exe (docs/facts/exe-fixes.md). Nothing
 * comes of it in the two controllers it stays in. The front end's poll takes
 * either bit only for something held (0x418376..0x4183EF). The one at
 * `[0x520888]` keeps it always: a film ends on any bit (0x480870), and the
 * results page asks FIRE and ACTION alone (0x48526D, 0x485291).
 */
export const CONTROLLER_PAD_DEFAULTS: readonly ButtonMask[] = [...PAD_DEFAULTS.slice(0, 14), 0x0200, 0x0100]

/** The first word the buttons are read through: words 0..3 are the stick's
 * (0x45DA0B..0x45DA43), and the buttons begin at word 4 (0x45DA4D). */
const FIRST_PAD_WORD = 4

/**
 * The pad's buttons as the input word: a word whose mask has any button in
 * common with the ones down gives its bit (0x45DA47..0x45DB55).
 */
export function padBits(words: readonly ButtonMask[], buttons: ButtonMask): InputWord {
  let bits: InputWord = 0
  for (let word = FIRST_PAD_WORD; word < WORDS; word++) {
    if ((words[word] & buttons) !== 0) bits |= 1 << word
  }
  return bits
}

/** The screen's twelve rows, top to bottom, as the words they bind — the
 * table 0x4D3010 read through 0x482490: words 9, 12, 13 and 15 have no row. */
export const ROW_WORDS: readonly BindingWord[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 14]

/** The key store's walk skips words 12 and 13 (0x42E215..0x42E223). */
const KEY_SWAP_SKIPS: readonly BindingWord[] = [12, 13]

/** The pad store refuses rows 0..3, FORWARD to RIGHT (0x42E270). */
export const FIRST_PAD_ROW = 4

/** A pad word keeps the mask's low sixteen bits (0x42E2B3). */
const PAD_WORD = 0xffff

/**
 * The DirectInput codes the screen can name, in the order of the table at
 * 0x4C0110 (97 of them, ended by −1): a code's NAME is fetext 361 + its place
 * here (0x42DFAD..0x42DFE9).
 */
export const NAMED_CODES: readonly ScanCode[] = [
  0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10,
  0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x20,
  0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2d, 0x2e, 0x2f, 0x30,
  0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40, 0x41,
  0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f, 0x50, 0x51,
  0x52, 0x53, 0x8d, 0x9c, 0x9d, 0xb3, 0xb5, 0xc7, 0xc8, 0xc9, 0xcb, 0xcd, 0xcf, 0xd0, 0xd1, 0xd2,
  0xd3
]

/** fetext: the first key name, UNKNOWN KEY for a code not in the table, and
 * JOY BUTTON (0x42DFE3, 0x42DFF7, 0x42E06D). */
export const KEY_NAME_TEXT: FetextIndex = 361
export const UNKNOWN_KEY_TEXT: FetextIndex = 458
export const JOY_BUTTON_TEXT: FetextIndex = 459

/** The bindings in force, and whether anything has been rebound since the
 * exe started — `[0x51AC54]`, set by both stores and never cleared. */
export interface Bindings {
  keys: ScanCode[]
  pad: ButtonMask[]
  /** The pad words of the front end's own controller, `[0x51A5B0]`, which work
   * the menus. It is built with its class's own at launch (0x426D91) and takes
   * the ones in force after a battle, from a LOAD that brings its own, and
   * from a button bound on CONTROLLER SETUP (0x42702C, 0x4271AA, 0x42C4D8,
   * 0x42E2FD). */
  frontEndPad: ButtonMask[]
  rebound: boolean
}

/** The front end is entered from a battle: its controller takes the pad words
 * in force (0x42702C, 0x4271AA). */
export function enterFromBattle(bindings: Bindings): void {
  bindings.frontEndPad = [...bindings.pad]
}

/**
 * A saved team is loaded: its bindings come into force, unless anything has
 * been rebound since the exe started. That is the exe's own defect: the flag
 * `[0x51AC54]` is never cleared, so one rebind keeps every later LOAD from
 * restoring keys, and the team takes the ones in force instead (0x42C4A5,
 * 0x42C4E2..0x42C503; docs/facts/exe-fixes.md).
 */
export function loadBindings(bindings: Bindings, saved: Pick<Bindings, 'keys' | 'pad'>): void {
  if (bindings.rebound) return
  bindings.keys = [...saved.keys]
  bindings.pad = [...saved.pad]
  bindings.frontEndPad = [...saved.pad]
}

/** The bindings as the frontend's cold entry leaves them (0x482340, and its
 * own controller 0x45DD90). */
export function defaultBindings(): Bindings {
  return {
    keys: [...KEY_DEFAULTS],
    pad: [...PAD_DEFAULTS],
    frontEndPad: [...CONTROLLER_PAD_DEFAULTS],
    rebound: false
  }
}

/** The fetext index of a key's name on the screen. */
export function keyNameText(code: ScanCode): FetextIndex {
  const at = NAMED_CODES.indexOf(code)
  return at < 0 ? UNKNOWN_KEY_TEXT : KEY_NAME_TEXT + at
}

/**
 * The number the screen prints after JOY BUTTON: the mask's lowest set bit
 * plus one, 0 for an empty mask (0x42DE80, `inc eax` at 0x42E069).
 */
export function padButtonNumber(mask: ButtonMask): number {
  for (let bit = 0; bit < WORDS; bit++) if ((mask >> bit) & 1) return bit + 1
  return 0
}

/** Whether a row shows, and takes, a pad binding at all (0x42E053, 0x42E270). */
export const rowTakesPad = (row: BindingRow): boolean => ROW_WORDS[row] >= FIRST_PAD_ROW

/**
 * The key store, 0x42E1D0: the row's word takes the code, and the FIRST other
 * word holding that code — words 12 and 13 passed over — takes the old one.
 * One swap at most.
 */
export function storeKey(bindings: Bindings, row: BindingRow, code: ScanCode): void {
  const word = ROW_WORDS[row]
  const old = bindings.keys[word]
  bindings.keys[word] = code
  bindings.rebound = true
  for (let other = 0; other < WORDS; other++) {
    if (KEY_SWAP_SKIPS.includes(other) || other === word) continue
    if (bindings.keys[other] === code) {
      bindings.keys[other] = old
      return
    }
  }
}

/**
 * The pad store, 0x42E270. Refused on rows 0..3 (answers false, and the
 * capture stays armed). Otherwise the row's word takes the mask's low sixteen
 * bits, and EVERY other word equal to the whole mask takes the old one.
 */
export function storePad(bindings: Bindings, row: BindingRow, mask: ButtonMask): boolean {
  if (!rowTakesPad(row)) return false
  const word = ROW_WORDS[row]
  const old = bindings.pad[word]
  bindings.pad[word] = mask & PAD_WORD
  for (let other = 0; other < WORDS; other++) {
    if (other !== word && bindings.pad[other] === mask) bindings.pad[other] = old
  }
  bindings.frontEndPad = [...bindings.pad]
  bindings.rebound = true
  return true
}
