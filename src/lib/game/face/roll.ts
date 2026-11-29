// WHEN a pig's face changes: at every clip start, at every blink's end, and
// through every line it speaks.
//
// The picker (./pick.ts) has three callers in the exe (`anim/faces.md` in the
// disasm repo):
//
// - every clip start: `Pig::SetAnim` (0x471F41) and the repeat of the same
//   clip (0x4722F2) reach 0x4735C0, which rolls the face — unless the pig is
//   speaking, while its speech handle is up (0x4735D7);
// - every blink's end: with no blink up, one frame in 32 at random
//   (0x46DC6B) starts one, 0x472DA0 — the eyes shut and `3 + rand&3`
//   frames on the counter. The frame that counter runs out, a silent pig's
//   face rolls whole (0x46DC9B) and a speaking one's eyes go back to its
//   resting eyes (0x46DCAD). So a pig standing still rolls its face again
//   about every 36 frames;
// - the end of a line (0x46DC47), and then the flat mouth on top (0x46DC50).
//
// While the line is up the LIPS flap, the speech arm of the pig's update
// (0x46DBEC..0x46DC36): the lip counter `[pig+0x3C2]` — 0xFF when no line has
// been counted (the constructor, 0x466E3C) — starts at 3 (0x46DBFA) and counts
// down one a frame; the frame it reaches nought the eyes go back to the
// resting eyes unless a blink is up (0x46DC2A) and the lip picker (./lips.ts)
// sets the next mouth and the next count. That picker also clears the blink's
// flag `[pig+0x3C1]` (0x472D39, 0x472D5B, 0x472D74), so a blink a lip change
// meets keeps its shut eyes until the next lip change but never ends in a
// roll. The face a hit sets is ./hit.ts.
//
// One frame is `FRAME_SECONDS` (lib/game/ballistics.ts), the rate of
// everything the exe counts in frames (docs/facts/time.md).
//
// Pure: the state goes in and comes out, and the rolls come from the `Random`
// handed in.

import type { Random } from '../random'
import { pickLips } from './lips'
import { below, Eyes, Mouth } from './pick'
import type { Face } from './pick'

/** A pig's face as it stands, its blink, and its lips. */
export interface FaceRoll {
  face: Face
  /** Frames of the blink still to run, the exe's `[pig+0x3C3]`; nought when no
   * blink is up (`[pig+0x3C1]` clear). */
  blink: number
  /** Frames until the next lip change, the exe's `[pig+0x3C2]`; null while no
   * line is being counted (0xFF). */
  lips: number | null
}

/** What one frame of the face asks of the pig. */
export interface FaceFrame {
  /** Roll a face (./pick.ts) off the pig as it stands. */
  pick: () => Face
  /** Its own resting eyes (./resting.ts). */
  resting: Eyes
  /** Whether a line of its own is in the air: its speech handle is up (0x4735D7). */
  speaking: boolean
}

/** A face nobody has rolled for yet: no blink up, no line counted. */
export const firstRoll = (face: Face): FaceRoll => ({ face, blink: 0, lips: null })

/** One frame in this many starts a blink (0x46DC6B). */
export const BLINK_ODDS = 32

/** A blink lasts `3 + rand&3` frames (0x472DB1..0x472DBA). */
export const BLINK_SHORTEST = 3
export const BLINK_SPREAD = 4

/** The first lip change comes this many frames into a line (0x46DBFA). */
export const LIPS_FIRST = 3

/** A clip has started: the face rolls, unless the pig is speaking, and a blink
 * already up runs on — its counter is not the picker's (0x4735C0). */
export const clipStarted = (roll: FaceRoll, frame: FaceFrame): FaceRoll =>
  frame.speaking ? roll : { ...roll, face: frame.pick() }

/** The speech arm (0x46DBEC..0x46DC55), ahead of the blink in the same frame. */
function speech(roll: FaceRoll, frame: FaceFrame, random: Random): FaceRoll {
  if (!frame.speaking) {
    if (roll.lips === null) return roll
    // The line has ended: the face rolls, then the flat mouth goes on top and
    // the counter goes back to 0xFF (0x46DC47, 0x46DC50, 0x46DC55).
    return { face: { eyes: frame.pick().eyes, mouth: Mouth.Flat }, blink: roll.blink, lips: null }
  }
  const lips = (roll.lips ?? LIPS_FIRST) - 1
  if (lips > 0) return { ...roll, lips }
  // The eyes back to rest unless a blink is up (0x46DC15..0x46DC2A), then the
  // next mouth — and the blink's flag down (./lips.ts, 0x472D39).
  const eyes = roll.blink > 0 ? roll.face.eyes : frame.resting
  const next = pickLips(roll.face.mouth, random)
  return { face: { eyes, mouth: next.mouth }, blink: 0, lips: next.frames }
}

/** The blink (0x46DC5C..0x46DCB2). */
function blinking(roll: FaceRoll, frame: FaceFrame, random: Random): FaceRoll {
  if (roll.blink === 0) {
    if (below(random, BLINK_ODDS) !== 0) return roll
    // 0x472DA0: the eyes shut, the blink up, and the counter.
    return {
      face: { eyes: Eyes.Shut, mouth: roll.face.mouth },
      blink: BLINK_SHORTEST + below(random, BLINK_SPREAD),
      lips: roll.lips
    }
  }
  const blink = roll.blink - 1
  if (blink > 0) return { ...roll, blink }
  // Run out: the blink is down (0x46DC88), and a silent pig's face rolls whole
  // (0x46DC9B) where a speaking one's eyes go back to rest (0x46DCAD).
  const face = frame.speaking ? { eyes: frame.resting, mouth: roll.face.mouth } : frame.pick()
  return { face, blink: 0, lips: roll.lips }
}

/** One frame of the face: the lips, then the blink. */
export const stepFace = (roll: FaceRoll, frame: FaceFrame, random: Random): FaceRoll =>
  blinking(speech(roll, frame, random), frame, random)
