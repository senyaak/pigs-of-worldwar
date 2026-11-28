// WHEN a pig's face rolls: at every clip start and at every blink's end.
//
// The picker (./pick.ts) has three callers in the exe (`anim/faces.md` in the
// disasm repo):
//
// - every clip start: `Pig::SetAnim` (0x471F41) and the repeat of the same
//   clip (0x4722F2) reach 0x4735C0, which rolls the face;
// - every blink's end: with no blink up, a frame whose `rand() & 0x1F` is
//   nought (0x46DC6B) starts one, 0x472DA0 — the eyes shut and `3 + rand&3`
//   frames on the counter. The frame that counter runs out, the face rolls
//   whole (0x46DC9B). So a pig standing still rolls its face again about every
//   36 frames;
// - the end of a voice line (0x46DC47), with the lip flap and the speaking
//   pig's other rules — not built: the remake's voice does not say which pig
//   is talking.
//
// One frame is `FRAME_SECONDS` (lib/game/ballistics.ts), the rate of
// everything the exe counts in frames (docs/facts/time.md).
//
// Pure: the state goes in and comes out, and the rolls come from the `Random`
// handed in.

import type { Random } from '../random'
import { below, Eyes } from './pick'
import type { Face } from './pick'

/** A pig's face as it stands, and its blink. */
export interface FaceRoll {
  face: Face
  /** Frames of the blink still to run, the exe's `[pig+0x3C3]`; nought when no
   * blink is up (`[pig+0x3C1]` clear). */
  blink: number
}

/** One frame in this many starts a blink: `test al, 0x1F` (0x46DC6B). */
export const BLINK_ODDS = 32

/** A blink lasts `3 + rand&3` frames (0x472DB1..0x472DBA). */
export const BLINK_SHORTEST = 3
export const BLINK_SPREAD = 4

/** A clip has started: the face rolls, and a blink already up runs on — its
 * counter is not the picker's (0x4735C0). */
export const clipStarted = (roll: FaceRoll, pick: () => Face): FaceRoll => ({ face: pick(), blink: roll.blink })

/** One frame of the blink (0x46DC5C..0x46DCB2), for a pig that is not
 * speaking. */
export function stepFace(roll: FaceRoll, pick: () => Face, random: Random): FaceRoll {
  if (roll.blink === 0) {
    if (below(random, BLINK_ODDS) !== 0) return roll
    // 0x472DA0: the eyes shut, `[pig+0x3C1] = 1`, and the counter.
    return {
      face: { eyes: Eyes.Shut, mouth: roll.face.mouth },
      blink: BLINK_SHORTEST + below(random, BLINK_SPREAD)
    }
  }
  const blink = roll.blink - 1
  if (blink > 0) return { face: roll.face, blink }
  // Run out: the blink is down and the face rolls whole (0x46DC88, 0x46DC9B).
  return { face: pick(), blink: 0 }
}
