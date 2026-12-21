// A STEP WITH NOTHING TO RUN ON: the remote clock 0x48CEF0 (read whole to
// 0x48CFE7) waits while the acting side's ring is empty, handles the leavers
// once past 5 seconds, and takes the acting side as departed 10 seconds after
// that (`frontend/network-battle-sync.md` § The remote clock, in the disasm
// repo).
//
// Pure: the wait's own state and what each pass of it answers. The clock is
// the caller's, `timeGetTime` milliseconds.

import type { Millis } from './startWait'

/** Past this the leavers are handled, once (`cmp eax, 0x1388; jbe`, 0x48CF5F). */
export const LEAVERS_AFTER_MS = 5000

/** …and past this after that the acting side is taken as departed
 * (`cmp eax, 0x2710; ja`, 0x48CF7B). */
export const DEPART_AFTER_MS = 10000

export interface Stall {
  /** `t`: the wait's start (0x48CEFE), taken again once the leavers are
   * handled (0x48CF71). */
  since: Millis
  /** `bl`: whether the leavers have been handled in this wait (0x48CF75). */
  leaversDone: boolean
}

export const freshStall = (now: Millis): Stall => ({ since: now, leaversDone: false })

/** What one pass of the wait does. */
export enum StallStep {
  /** Nothing yet: the screen stands still. */
  Wait,
  /** The leavers are handled, 0x4618B0 (0x48CF6C). */
  Leavers,
  /** The acting side is taken as departed, 0x4616B0 (0x48CFBB). */
  Depart
}

/** One pass of the wait's loop (0x48CF57..0x48CFB0). */
export function stallStep(stall: Stall, now: Millis): StallStep {
  if (!stall.leaversDone && now - stall.since > LEAVERS_AFTER_MS) {
    stall.since = now
    stall.leaversDone = true
    return StallStep.Leavers
  }
  return now - stall.since > DEPART_AFTER_MS ? StallStep.Depart : StallStep.Wait
}
