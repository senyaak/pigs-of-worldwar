// THE HEART ON A PIG'S NAME PLATE takes its colour off the pig's STATUS.
//
// The exe's plate routine picks the heart glyph's colour from a stride-12
// table at 0x4CF2A0 by the status word (0x45A6C1..0x45A6DB, `text/notes.md`
// and `weapons/gas.md` § FREEZE in the disasm repo): index 2, (100,100,230)
// BLUE, for the freeze's bit 2, and it is tested FIRST, so it beats the
// poison's index 3, (100,230,100) green. Madness's bit 4 is not tested and has
// no colour. Which tint is a rule, so it is here; the colours themselves are
// the dashboard's (ui/hud/layout.ts).
//
// Pure, like the rest of lib/game.

export enum HeartTint {
  /** No status the plate shows: the table's index 0, red. */
  Plain,
  /** The poison's bit 8: green. */
  Poisoned,
  /** The freeze's bit 2: blue, over the poison's green. */
  Frozen
}

export const heartTintOf = (frozen: boolean, poisoned: boolean): HeartTint =>
  frozen ? HeartTint.Frozen : poisoned ? HeartTint.Poisoned : HeartTint.Plain
