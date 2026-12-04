// THE CLOCK THE PATH SEARCH IS HELD TO (`ai/path-search.md` § The budget).
//
// The exe gives a search 8 hundredths of the battle clock `[0x520878]`
// (0x461B1E..0x461B27), and the search moves that clock itself: every cell it
// enters calls 0x481140 (0x46389F), which reads the real time in milliseconds,
// adds what has passed since its last stamp to a running total — at most
// 200 ms a call — writes the clock as that total × 100 / 1000 rounded down,
// and stamps again (0x481140..0x4811A0). So a search gets 71 to 80 ms of the
// machine's real time, shared by every depth.
//
// The clock is injected, so the search stays pure: the brain's process hands
// in one over its own millisecond reader (src/brain/), a spec drives one by
// hand, and a headless battle — which has to replay the same from the same
// seed — hands in the still one, the exe on a machine fast enough that no
// search reaches the budget.
//
// That the reader 0x481140 calls (`[0x550238]`) is a millisecond clock is the
// notes' inference (senyaak/pigs-disasm#263 checks it); should it read
// something else, only the reader handed to `millisecondClock` changes.

/** The hundredths a search is given: the budget is the clock + 8
 * (0x461B24). */
export const SEARCH_BUDGET = 8

/** The most real time one call of 0x481140 counts, in ms (0x481155..0x48115C). */
export const CELL_CAP_MS = 200

/** The battle clock `[0x520878]`, in hundredths of a second. */
export type Hundredths = number

/** The battle clock as the path search sees it. */
export interface SearchClock {
  /**
   * The clock as it stands when a search begins: what its budget is set
   * from (0x461B1E).
   */
  begin(): Hundredths
  /**
   * **0x481140**, called as each cell is entered (0x46389F): moves the clock
   * by the real time since the last call and answers it.
   */
  tick(): Hundredths
}

/**
 * The exe's clock over a millisecond reader: the running total `[host+0x494]`,
 * the stamp `[host+0x490]`, both 32-bit as the exe keeps them.
 *
 * `begin` stamps the reader as it stands. In the exe the stamp the first cell
 * counts from is the battle driver's, written at the end of its last pass
 * (0x47FC66): the first cell counts the step's work before the search, and
 * counts again the time from that stamp to the pass's head, chiefly the
 * picture the last pass drew (`ai/path-search.md` § The budget,
 * 0x47FA42..0x47FAA6). The brain's process runs no driver pass and draws no
 * picture: its search counts from its own start, so the 71 to 80 ms are the
 * search's own.
 */
export function millisecondClock(read: () => number): SearchClock {
  /** `[host+0x494]`: the milliseconds counted. */
  let total = 0
  /** `[host+0x490]`: the reader at the last call. */
  let stamp = Math.floor(read()) >>> 0
  /** `[0x520878]`: total × 100 / 1000, the product kept to 32 bits and
   * divided unsigned (0x48116F..0x48118E). */
  const hundredths = (): Hundredths => Math.floor((Math.imul(total, 100) >>> 0) / 1000)
  return {
    begin() {
      stamp = Math.floor(read()) >>> 0
      return hundredths()
    },
    tick() {
      const now = Math.floor(read()) >>> 0
      // The time since the stamp, signed, held to 200 (0x48114F..0x48115C).
      const passed = Math.min((now - stamp) | 0, CELL_CAP_MS)
      total = (total + passed) | 0
      stamp = now
      return hundredths()
    }
  }
}

/** A clock that never moves: every search runs to its end, as the exe's does
 * on a machine fast enough that no search reaches the budget. The headless
 * battle's, so the same seed plays the same. */
export const stillClock: SearchClock = {
  begin: () => 0,
  tick: () => 0
}
