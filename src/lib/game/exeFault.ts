// WHERE THE PC EXE CRASHES IN A BATTLE, and what the battle says about it.
//
// A defect of the exe is built as the exe has it (docs/facts/exe-fixes.md), one
// that ends the program included. An access violation in the exe's battle has
// nothing to catch it: the picture stops, the process ends and the player is
// back on the desktop, with no message of the game's, no menu and nothing
// written on the way out (`library/exception-filter.md` § What the player
// sees). So where the exe faults, the engine names the fault and stands still
// (lib/game/battle/machine.ts, the `exeFaulted` event), and the app, which is
// the only one that can, logs it and quits (renderer/src/ui/battle/exeFault.ts).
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
