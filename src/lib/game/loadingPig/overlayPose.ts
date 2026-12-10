// THE OVERLAY PIG'S POSE — the bones' turns and the body's offset for one
// draw, plain or eased (`[exe]` frontend/display-overlay.md § A clip change).
//
// The library reads a keyframe straight out of `MCAP.MAD` at `clip`'s first
// keyframe plus `frame` keyframes (dll 0x10011FD1..0x10011FF3), and the clips
// lie end to end in the file, so a frame past a clip's last is the NEXT
// clip's first. The load screen's look-around reaches it: its phase t·7 is
// 4095 at t = 585, and its last value, past 4095, is drawn once more as the
// pig turns to come at the camera (pigmap/load-screen.md § The two branches,
// 0x4805F9..0x48064A). Built as the exe has it (docs/facts/exe-fixes.md).
//
// A blend takes each value `kept + (now − kept)·w`: the three angles of a bone
// one by one, with no turn taken the short way round, and the keyframe's head
// made whole toward zero (dll 0x10012149..0x1001237A).

import type { ClipFrames } from '../clipPose'
import { BONE_COUNT } from '../clipPose'
import { fromEulerXYZ } from '../quaternion'
import type { Quat } from '../quaternion'
import type { Keyframe, OverlayPose } from './overlayObject'

/** Bones 1..8 are the weapon channel's (dll 0x10012149..0x100121A1); bone 0
 * is the primary's again (0x1001223F..0x10012289). */
const UPPER_FIRST = 1
const UPPER_LAST = 8

export interface PosedBody {
  /** Every bone's own turn, parent-relative. */
  turns: Quat[]
  /** The keyframe head's first triple, model units: what the library adds to
   * the root's bind offset. */
  root: { x: number; y: number; z: number }
}

/** Where a keyframe lies: `frame` keyframes on from `clip`'s first, walking
 * into the clips after it. Null past the last clip. */
function locate(clips: readonly ClipFrames[], at: Keyframe): { clip: ClipFrames; frame: number } | null {
  let index = at.clip
  let frame = at.frame
  while (index < clips.length) {
    const clip = clips[index]
    if (!clip) return null
    if (frame < clip.frameCount) return { clip, frame }
    frame -= clip.frameCount
    index++
  }
  return null
}

/** One keyframe's numbers: 15 × 3 angles and the head's first triple. */
interface Numbers {
  angles: ArrayLike<number>
  head: [number, number, number]
}

function numbersOf(clips: readonly ClipFrames[], at: Keyframe): Numbers {
  const found = locate(clips, at)
  if (!found) {
    // Not a failure: a clip list too short for the keyframe (a spec's, or an
    // install without MCAP) stands in the bind pose.
    return { angles: new Float32Array(BONE_COUNT * 3), head: [0, 0, 0] }
  }
  const { clip, frame } = found
  const base = frame * BONE_COUNT * 3
  const angles = clip.rotations.subarray(base, base + BONE_COUNT * 3)
  const roots = clip.roots
  const head: [number, number, number] = roots
    ? [roots[frame * 3] ?? 0, roots[frame * 3 + 1] ?? 0, roots[frame * 3 + 2] ?? 0]
    : [0, 0, 0]
  return { angles, head }
}

const turnOf = (angles: ArrayLike<number>, bone: number): Quat =>
  fromEulerXYZ(-angles[bone * 3], -angles[bone * 3 + 1], -angles[bone * 3 + 2])

const lerp = (from: number, to: number, weight: number): number => from + (to - from) * weight

/** The pose a draw shows (`drawOverlay`'s answer), out of the clips. */
export function overlayPose(clips: readonly ClipFrames[], pose: OverlayPose): PosedBody {
  const now = numbersOf(clips, pose.now)
  if (!pose.blend) {
    const turns = Array.from({ length: BONE_COUNT }, (_, bone) => turnOf(now.angles, bone))
    return { turns, root: { x: now.head[0], y: now.head[1], z: now.head[2] } }
  }
  const kept = numbersOf(clips, pose.kept)
  const upper = numbersOf(clips, pose.upperKept)
  const w = pose.weight
  const turns: Quat[] = []
  for (let bone = 0; bone < BONE_COUNT; bone++) {
    const from = bone >= UPPER_FIRST && bone <= UPPER_LAST ? upper : kept
    const at = bone * 3
    turns.push(
      fromEulerXYZ(
        -lerp(from.angles[at], now.angles[at], w),
        -lerp(from.angles[at + 1], now.angles[at + 1], w),
        -lerp(from.angles[at + 2], now.angles[at + 2], w)
      )
    )
  }
  // The head's triple, made whole toward zero (dll 0x1001228F..0x1001237A,
  // 0x10014210).
  const head = (axis: number): number => Math.trunc(lerp(kept.head[axis], now.head[axis], w))
  return { turns, root: { x: head(0), y: head(1), z: head(2) } }
}
