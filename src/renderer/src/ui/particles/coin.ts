// The frontend's COIN, where it is drawn. Pure: no DOM, no canvas, so a unit
// spec holds it to the exe's numbers (unit/coinQuad.spec.ts).
//
// Read offset by offset in `frontend/coins.md` § The quad (disasm repo, the
// 2026-12-09 re-read), class vtable 0x4BC3B0, its draw 0x419950: the record
// it hands `afDraw2dPolyIn3dWorld` takes 0x28 as its width and its height
// (0x419980..0x419989), and under the record's flag 0x10 the library halves
// each to put the corners 20 either side of the point (_d3d.dll
// 0x1000F292..0x1000F2B6): 0x28 is the quad's WHOLE width, not a half.
//
// What the player sees: every coin a 40 px square on the 640x480 screen,
// centred 10 px left of and 20 px above its point, its y doubled from the
// frontend's half-height space.
//
// And when an award's chain of them starts, which is the settled flag's word.
//
// The coin's flight still lives in ui/playerScreen.ts; its art and its move
// onto the frontend's particle list are senyaak/pigs-of-worldwar#796.

import { settled } from '../settled'

/** Whether a squad's award starts to fly in on this tick: one is waiting, and
 * the front end's settled flag is up (0x4287CB..0x428830). The flag is up from
 * the first tick of the squad's slide-in (ui/settled.ts), so nothing waits for
 * the squad to be home. */
export const awardStarts = (award: number): boolean => award > 0 && settled()

/** The quad's width and height, edge to edge (0x419980, 0x419985, 0x419989;
 * _d3d.dll 0x1000F292). */
export const COIN_SIZE = 40

/** Where a coin's quad stands on the 640x480 screen. */
export interface CoinQuad {
  left: number
  top: number
  size: number
}

/** The quad of a coin at (x, y), y in the frontend's half-height space: its
 * centre `(x - 10, 2(y - 10))` (0x419953..0x419972; the added
 * `[0x51AC58]`/`[0x51AC5C]` are never written, so 0), its corners half the
 * size either side (0x1000F292..0x1000F2B6). */
export function coinQuad(x: number, y: number): CoinQuad {
  const half = COIN_SIZE / 2
  return { left: x - 10 - half, top: (y - 10) * 2 - half, size: COIN_SIZE }
}
