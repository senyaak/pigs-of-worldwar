// THE FRAME A ROUND IS FLYING, and what it began inside of.
//
// `[exe]` The sweep asks about a round's whole frame at once, from where the frame
// began (0x41678C..0x4167D7, 0x41688B), and nothing asks about the spot a round is
// born at (0x479F60..0x47D080, 0x431F00..0x43854C): its first test is its first
// frame's. A body the frame began inside of was gone into by no face, so it is met
// only where the frame ends, if the round still touches it there
// (`weapons/fire/muzzle-in-box.md`, `movement/sweep-point-mover.md`,
// `movement/sweep.md` § The test). So a pistol's round, born on the far side of a
// touching pig's skin, flies out of it and misses: the exe's defect, built as it is
// (docs/facts/exe-fixes.md).
//
// The remake tests a frame in pieces, and a piece of it that ends inside such a box
// would be a hit the exe never has. So the box waits for the frame's end.
//
// Pure, game space, Y-down.

import { beganIn } from './boxEntry'
import type { Oriented, Vec } from './orientedBox'

/** The exe's frame a piece of a round's flight is part of. */
export interface FrameWay {
  /** Where the frame began: for the first, where the round was born. */
  from: Vec
  /** Whether the frame ends where this piece of it does. */
  ended: boolean
}

/** Whether this box is not to be asked yet: the frame began inside it, and is not over. */
export const leftToEnd = (way: FrameWay, box: Oriented): boolean => !way.ended && beganIn(box, way.from)
