// THE SECOND LINE OF A PIG'S PLATE: its heart and its number, or one word.

/** What the plate of a pig at nought or under says in place of the two
 * (`scanner/name-plate.md`, 0x45A88E): gtext 0x10F, RIP. */
export const AT_NOUGHT = 0x10f

/**
 * The line for a pig on `health` whole points: the number beside a heart, only
 * above nought (0x45A81B), and under it the one word alone. A LIVING pig is
 * there: a blow leaves it at nothing until the turn-end pass takes it
 * (lib/game/health.ts).
 *
 * Null, and so no line at all, where the plates are the name alone
 * (lib/game/plateHealth.ts, `platesShowHealth`).
 */
export const healthLine = (
  health: number | null,
  strings: readonly string[]
): { words: string; heart: boolean } | null => {
  if (health === null) return null
  return health > 0 ? { words: String(health), heart: true } : { words: strings[AT_NOUGHT] ?? '', heart: false }
}
