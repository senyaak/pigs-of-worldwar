// The lift a landing on an OBJECT ends in: the body raised clear of whatever
// it touches, a step at a time.
//
// `[exe]` `movement/collision-box.md` § Where the box stands, 0x4798B0: a
// pig whose last contact was an object, not the landscape, is not put at the
// ground's height when it lands. The landing calls 0x4798B0 instead, which
// sweeps the body where it is; touching nothing, it stays. Otherwise the body
// goes up 32, 64, 96 and then 128 over where it landed (0x479A57..0x479AA5),
// and stays at the first of those that touches nothing, or at 128 up when
// none does. The canopy's landing on an object reaches it from 0x4718B1
// (`parachute/object-landing.md` § Landed), a plain one from 0x4709E1 and a flying
// one's settle from 0x4715C2 (`movement/landing.md` § A top and the ground in one
// frame).
//
// Asked here by a canopy (lib/game/canopyLanding.ts), a pig stopped on another
// (lib/game/battle/pigMeeting.ts) and a pig stopped by a top with the ground touched
// as well (lib/game/locomotion.ts); any other landing on an object puts it on the top.
//
// Pure, like the rest of lib/game.

/** One step of the lift: 32 in the exe (0x479A57). */
export const LIFT_STEP = 32
/** The highest it lifts: 128 in the exe (0x479A8E..0x479AA3). */
export const LIFT_MOST = 128

/**
 * Where feet that landed at `footY` on an object end up: there, when the body
 * touches nothing; else the first of a step, two, three or four steps higher
 * that touches nothing; else four steps higher. `touching` is asked with the
 * feet at a height. Game space, Y-down, so higher is smaller.
 */
export function liftClear(touching: (footY: number) => boolean, footY: number): number {
  for (let lift = 0; lift < LIFT_MOST; lift += LIFT_STEP) {
    if (!touching(footY - lift)) return footY - lift
  }
  return footY - LIFT_MOST
}
