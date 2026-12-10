// THE SAVE SLOTS — their names, and which one a new campaign takes.
//
// **The original keeps EIGHT slots**, `savearmy0..7` — `sprintf("%s%d")` at
// 0x42C3E7, and the no-save arm at 0x42C52D walks exactly that range
// (`army/notes.md`). Ours are the same eight names holding JSON instead of the
// exe's 680-byte struct, which is the shape `save.ts` owns.
//
// **Which slot a new campaign takes is the remake's own**: the original makes
// the player pick one on a SAVE ARMY screen, ours autosaves, so the slot is
// picked here and kept for the campaign's life (`renderer/src/campaign.ts`).

/** A save's name: its file's, less `.json` (`src/main/saves.ts`). */
export type SaveName = string

/** The eight slot names, the original's own. */
export const SLOTS: readonly SaveName[] = Array.from({ length: 8 }, (_, i) => `savearmy${i}`)

/**
 * The slot a new campaign writes: the first FREE one, or, all eight taken,
 * the oldest of them.
 *
 * `listed` is every save the folder listing could read, newest first (the
 * order `src/main/saves.ts` gives); `unreadable` the names it found and could
 * not read. Two things in the folder are never written over:
 *
 * - **a file that is not a slot.** The listing holds any validly named save,
 *   so "the oldest" is the oldest of the SLOTS in it, never the listing's
 *   last — a stray file there would take the campaign, and LOAD GAME, which
 *   lists only the slots, would never show it.
 * - **a save that could not be read.** It is not in `listed`, but its slot is
 *   not free: what is in it is unknown, and it may be a campaign the player
 *   has. It is not a candidate for "the oldest" either, for the same reason.
 *
 * Null when every slot is taken and none of them could be read — no slot
 * the campaign can take without writing over something unknown.
 */
export function slotForNewGame(
  listed: readonly SaveName[],
  unreadable: readonly SaveName[]
): SaveName | null {
  const free = SLOTS.find((slot) => !listed.includes(slot) && !unreadable.includes(slot))
  if (free) return free
  const slots = listed.filter((name) => SLOTS.includes(name))
  return slots[slots.length - 1] ?? null
}
