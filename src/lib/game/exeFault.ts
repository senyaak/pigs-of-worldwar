// WHERE THE PC EXE CRASHES, in a battle or while one loads, and what is said of it.
//
// A defect of the exe is built as the exe has it (docs/facts/exe-fixes.md), one
// that ends the program included. An access violation in the exe's battle has
// nothing to catch it: the picture stops, the process ends and the player is
// back on the desktop, with no message of the game's, no menu and nothing
// written on the way out (`library/exception-filter.md` § What the player
// sees). So where the exe faults, the engine names the fault and stands still
// (lib/game/battle/machine.ts, the `exeFaulted` event), and the app, which is
// the only one that can, logs it and quits (renderer/src/ui/battle/exeFault.ts).
// A level that faults as it loads has no battle yet: its load says it
// (renderer/src/ui/stoppedLoad.ts).
//
// Pure: plain data, so that it crosses the brain's pipe (lib/game/brainPort.ts).

/** One place where the exe faults and the program ends. */
export interface ExeFault {
  /** The instruction that faults. */
  address: number
  /** What the battle was doing, for the log. */
  what: string
  /** Where to read about it, for the log. */
  see: string
}

/**
 * **The computer's re-think with no target.** The re-think 0x444740 that starts
 * with the target 0 picks one afresh; when there is nobody to pick, its empty
 * list reads the target's state through 0 (0x444774..0x44477C;
 * `ai/rethink-no-target.md` § The read). The patch: `rethinkTarget` in
 * lib/game/patches.ts.
 */
// exe: ai/rethink-no-target.md, 0x44477C
export const RETHINK_NO_TARGET: ExeFault = {
  address: 0x44477c,
  what: 'the computer thinks again with no target and nobody to pick',
  see: 'docs/facts/exe-fixes.md, issue #822'
}

/**
 * **A level loaded with no side.** After the campaign's stop the side count is
 * 0 (lib/game/campaignStop.ts), and a level started then comes as far as the
 * dashboard: its set-up looks for the sides' standing with at least two of them
 * (0x45F25D..0x45F268) and takes the first off an empty list. Which level it is
 * does not matter.
 */
// exe: army/campaign-lap.md § 7, 0x45F26A
export const LOAD_NO_SIDE: ExeFault = {
  address: 0x45f26a,
  what: 'a level loads with no side, after the campaign stopped',
  see: 'docs/facts/exe-fixes.md, issue #1396'
}

/** How many of the load's 17 stages are done by then: the bar's last step
 * (0x45CF90, called fifteen times from 0x485A28 to 0x485DF4, before the
 * dashboard at 0x485E18; the other two are 0x485E61 and 0x485EBB). */
export const NO_SIDE_STAGES = 15
