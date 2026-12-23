// A MINE THE PLANT PASS MEETS IN THE AIR: one of a MINE SHELL's children still
// coming down, or an AP MINE an explosion threw, when the turn's wait plants
// the mines.
//
// The pass 0x436E40 walks every projectile there is, and the gate in front of
// it asks the body of the OLDEST one alone (0x436DD0, 0x436E02; when it runs is
// lib/game/battle/plantPass.ts). So with the oldest at rest it meets the others
// wherever they are, and one more than 0x20 over the ground under it is refused
// there (0x436F25..0x436F4D): state 1, its counter at nought (0x43759D,
// 0x4375A7), a countdown over it as it falls on. It goes off when that is out,
// in the air or where it has come down; the water stops the count with
// everything else about it (0x435F8E..0x435FEA). `weapons/mine-shell-child-doused.md`
// § The plant pass can reach a child before its douse.
//
// The pass itself is lib/game/mines.ts (`bedAll`), the fall lib/game/lobs.ts.
//
// Pure, seconds and game space (Y-DOWN), like the rest of lib/game.

import { fromExeFrames } from './ballistics'
import { framesFlown } from './frameClock'
import type { Lobbed } from './grenade'
import type { Laid } from './mines'

/** The fuse of a mine refused in the air, on the frames of its own flight. */
export interface RefusedFuse {
  /** The exe's frames it has left, as a mine going off counts them on the
   * ground (`Tripped.left`, lib/game/trippedMine.ts): state 1 down to nought,
   * state 6 the frame under it, and gone off in the next. */
  left: number
  /** How many frames of its flight it has counted by, those before the pass
   * among them. */
  counted: number
}

/** A mine in the air as the plant pass finds it. */
export interface FallingMine {
  /** What it is and where its last frame left it. */
  mine: Pick<Laid, 'id' | 'x' | 'y' | 'z' | 'skill' | 'heading'>
  /** Whether it has parked, state 3: its arming count is over (0x4369C6). */
  parked: boolean
  /** The pass turns it down, with this many frames of fuse. */
  refuse(left: RefusedFuse['left']): void
  /** …or has made it its tile's bit: it is no projectile any more. */
  planted(): void
}

/** The fuse a mine refused at this `age` begins. */
export const refusedFuse = (left: RefusedFuse['left'], age: Lobbed['age']): RefusedFuse => ({
  left,
  counted: framesFlown(age)
})

/** One of its updates, at a frame's end after its contacts. True when it goes
 * off. */
export function countRefused(fuse: RefusedFuse): boolean {
  fuse.left -= 1
  fuse.counted += 1
  return fuse.left < -1
}

/** The seconds of its flight, `age` long, that its fuse has not counted yet. */
export const uncounted = (fuse: RefusedFuse, age: Lobbed['age']): number => age - fromExeFrames(fuse.counted)
