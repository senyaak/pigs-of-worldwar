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
// A search never stamps the reader at its start: the budget is the clock as
// it stands + 8 (0x461B1E..0x461B27, no call of 0x481140 and no store to the
// stamp between), so its first cell counts all the time since the last stamp
// written — the previous search's last cell (0x481194) or the end of the
// battle driver's last pass (0x47FC66). That time is the step's own work
// before the search: the think and the plan, the grid and its rings
// (0x462530, called at 0x461B19), and between two searches of one step the
// work after the first (a chooser's search, then the walk's).
//
// The clock is injected, so the search stays pure: the brain's process hands
// in one over its own millisecond reader (src/brain/) and stamps it as each
// decision starts, a spec drives one by hand, and a headless battle — which
// has to replay the same from the same seed — hands in the still one, the
// exe on a machine fast enough that no search reaches the budget.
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
   * from (0x461B1E). Only a read: the stamp stays where it was.
   */
  begin(): Hundredths
  /**
   * **0x481140**, called as each cell is entered (0x46389F): moves the clock
   * by the real time since the last call and answers it.
   */
  tick(): Hundredths
}

/** The exe's clock over a millisecond reader, with the stamp the battle
 * driver writes. */
export interface MillisecondClock extends SearchClock {
  /**
   * Stamp `[host+0x490]` with the reader as it stands, the total left as it
   * is: what the battle driver writes as its pass ends (0x47FC66). The brain's
   * process has no driver pass; one decision is its pass, stamped once as
   * `decide` starts, so the first cell of its first search counts the
   * decision's work before it, and every later search the work since the
   * search before.
   */
  stamp(): void
}

/**
 * The exe's clock over a millisecond reader: the running total `[host+0x494]`,
 * the stamp `[host+0x490]`, both 32-bit as the exe keeps them. Stamped as it
 * is made (0x47FA29 stamps a stamp still 0).
 *
 * What it leaves out is the exe's driver head: it adds the time since the
 * stamp to the total without re-stamping (0x47FA42..0x47FAA6), so in the exe
 * the first cell counts that time again, chiefly the picture the last pass
 * drew (`ai/path-search.md` § The budget). The brain's process draws no
 * picture, and its pass, a decision, has no head before the stamp.
 */
export function millisecondClock(read: () => number): MillisecondClock {
  /** `[host+0x494]`: the milliseconds counted. */
  let total = 0
  /** `[host+0x490]`: the reader at the last call. */
  let stamp = Math.floor(read()) >>> 0
  /** `[0x520878]`: total × 100 / 1000, the product kept to 32 bits and
   * divided unsigned (0x48116F..0x48118E). */
  const hundredths = (): Hundredths => Math.floor((Math.imul(total, 100) >>> 0) / 1000)
  return {
    stamp() {
      stamp = Math.floor(read()) >>> 0
    },
    begin: hundredths,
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
