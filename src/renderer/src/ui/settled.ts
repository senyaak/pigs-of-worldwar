// THE FRONT END'S SETTLED FLAG, the exe's `[0x512E48]`: one flag for the whole
// front end, written and read in this order once a tick (`frontend/particles.md`
// in the disasm repo; docs/facts/frontend-particles.md):
//
// 1. the player's input moves the light, and asks the needle, the lamps and the
//    dials for their frames (0x418350);
// 2. the walker SETS the flag for the record on show (0x427879), or clears it
//    for one that is leaving (0x42A27A);
// 3. that record's update runs, and a widget it asks for a frame other than the
//    one it is on CLEARS the flag (0x423E60);
// 4. the squad's coin chain (0x4287D4) and then the particle pump (0x42766F)
//    read what is left.
//
// So what input asks for in 1 is forgotten in 2, and what counts is a REQUEST in
// 3, not a widget still walking: an update that asks once drops the flag for one
// tick, and one that asks on every tick holds it down until the widget is there.

let flag = false

/** The walk of the record on show (2), once a tick: after what the player's
 * input asked the widgets for, and before what the screen's own update does. */
export function walkRecord(leaving: boolean): void {
  flag = !leaving
}

/** A widget is asked for a frame other than the one it is on (3), which every
 * widget says for itself (ui/frames.ts). */
export function unsettle(): void {
  flag = false
}

export const settled = (): boolean => flag
