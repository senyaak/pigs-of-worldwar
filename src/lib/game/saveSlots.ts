// THE SAVE SLOTS: their names, and how the two screens that show them walk
// the list. LOAD GAME is the exe's record 10 and SAVE ARMY its record 21, one
// screen with one action changed (`frontend/load-save.md`).
//
// There are eight, `savearmy0..7` (the name is built at 0x42C3E7, and the
// slot scan on the way into either screen walks exactly that range, 0x42D2E6).
// Ours are the same eight names holding JSON instead of the exe's 680-byte
// struct, which is the shape `save.ts` owns.
//
// Pure: no canvas, no files.

/** A save's name: its file's, less `.json` (`src/main/saves.ts`). */
export type SaveName = string
/** A slot's place on the screen, 0..7 from the top. */
export type SlotRow = number

/** The eight slot names, the original's own. */
export const SLOTS: readonly SaveName[] = Array.from({ length: 8 }, (_, i) => `savearmy${i}`)

/** Which of the two screens is up: the record's kind, 8 or 9, the one thing
 * the cursor's rules ask (0x42A749, 0x42A8BD, 0x4277A1). */
export enum SlotScreen {
  Load = 8,
  Save = 9
}

/** The row lit as either screen opens: opening any record puts its light on
 * the first (0x42DD97). */
export const OPENING_ROW: SlotRow = 0

/** Where the cursor comes to stand once the slots are read: LOAD GAME pushes it
 * off an empty slot, down to the next one that holds an army (0x4277A1, kind 8
 * alone); SAVE ARMY leaves it where it is. */
export function standingRow(screen: SlotScreen, filled: readonly boolean[], at: SlotRow): SlotRow {
  if (screen === SlotScreen.Save || filled[at]) return at
  return stepSlot(screen, filled, at, 1)
}

/**
 * The cursor one row up (−1) or down (+1), wrapping at both ends (0x42A739,
 * 0x42A8A9). LOAD GAME steps over the empty slots and stands still when all
 * eight are (0x42A749, 0x42A8BD); SAVE ARMY stands on every one.
 */
export function stepSlot(screen: SlotScreen, filled: readonly boolean[], from: SlotRow, by: -1 | 1): SlotRow {
  let row = from
  for (let hops = 0; hops < filled.length; hops++) {
    row = (row + by + filled.length) % filled.length
    if (screen === SlotScreen.Save || filled[row]) return row
  }
  return from
}

/** What SELECT on a slot does. */
export enum SlotPress {
  /** The slot is taken: loaded, or written over. */
  Take = 'take',
  /** Nothing to load anywhere: the screen goes back. */
  Back = 'back',
  /** Swallowed. */
  Nothing = 'nothing'
}

/**
 * SELECT on the lit slot. SAVE ARMY writes any slot, a full one or an
 * unreadable one included, and asks nothing (0x42C399). LOAD GAME takes a slot
 * that holds an army; an empty one is swallowed while another holds one, and
 * with all eight empty it goes back (0x42C52D).
 */
export function pressSlot(screen: SlotScreen, filled: readonly boolean[], row: SlotRow): SlotPress {
  if (screen === SlotScreen.Save || filled[row]) return SlotPress.Take
  return filled.includes(true) ? SlotPress.Nothing : SlotPress.Back
}
