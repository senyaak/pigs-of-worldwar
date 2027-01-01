// A clip, sampled: what every bone is turned by at one moment of it.
//
// This was the mixer's job (`three/clips.ts`), which meant the pose only
// existed once something drew it — and the muzzle, the blade and the scope's
// eye all hang off the pose. It is arithmetic over the parsed clip, so it
// belongs where the rules are, and the renderer now WRITES the answer onto its
// bones rather than working out its own.
//
// The MCAP rotation convention, settled by analysis of the shipped data
// (anim/, three independent tests):
//
//   local = Rx(-x) · Ry(-y) · Rz(-z),  applied PARENT-RELATIVE.
//
// * NEGATED — the game's matrices are row-major (row-vector × matrix), the
//   transpose of three's convention; for a rotation, transpose = negate. Only
//   negated do the arms hang down out of the T-pose bind instead of sticking
//   up (solve-convention.js).
// * PARENT-RELATIVE, not absolute model space — in "Turning on Spot" the hip
//   is all zeros while the limbs move, so the body yaw is not baked into every
//   bone (solve-hierarchy.js).
// * XYZ order (lib/game/quaternion.ts).

import { CLIP_FPS } from './clips'
import type { ClipTiming } from './clips'
import { NO_TURN, fromEulerXYZ, inverse, multiply, slerp } from './quaternion'
import type { Quat } from './quaternion'

/** How many bones a keyframe carries (lib/formats/mcap.ts). */
export const BONE_COUNT = 15

/** A clip with its rotations — what a pose needs, where `ClipTiming` is all
 * the turn clock needs. */
export interface ClipFrames extends ClipTiming {
  /** frameCount × 15 × 3 floats: per-bone euler angles, radians. */
  rotations: Float32Array
  /** frameCount × 3: the body's own offset per frame, model units
   * (lib/formats/mcap.ts). Absent on a clip built by hand in a spec. */
  roots?: Float32Array
}

/**
 * Where the whole BODY sits this far into a clip, in model units — the head of
 * the keyframe, interpolated the way the library interpolates it (as integers,
 * `_d3d.dll` 0x1001228f).
 *
 * This is the animator's own offset of the root, and the only live component in
 * the shipped clips is y: 21 units of it over a stride in the run cycle, which is
 * the pig's BOB. Play asked three times for the part of the body that carries it
 * — "жёпка так и не вертится… там именно та часть тела не шевелится вообще" —
 * and nothing here was reading it: the rump has 4.9° of pitch off its own bone
 * and NOTHING else, so without this it is the one piece of the pig that holds
 * still (`animations/notes.md`).
 */
export function rootAt(clip: ClipFrames | null, seconds: number): { x: number; y: number; z: number } {
  if (!clip?.roots || clip.frameCount <= 0) return { x: 0, y: 0, z: 0 }
  const { first, second, between } = cursor(clip, seconds)
  const at = (frame: number, axis: number): number => clip.roots![frame * 3 + axis] ?? 0
  // AGAINST THE CLIP'S OWN FIRST FRAME, and that half is the remake's own
  // decision rather than a reading. The head's y is about −100 on every clip —
  // a hundred model units UP, since model space is Y-down — and the original
  // adds the whole of it to a body it has placed its own way. This engine stands
  // a pig by the foot offset it measured off the ART (lib/game/body.ts), so
  // adding the constant on top would lift every pig half its own hip height off
  // the ground. What is left is what MOVES: 21 units of bob over a stride in the
  // run cycle, 15 walking backwards, 2 standing about.
  const lerp = (axis: number): number =>
    at(first, axis) + (at(second, axis) - at(first, axis)) * between - at(0, axis)
  return { x: lerp(0), y: lerp(1), z: lerp(2) }
}

/**
 * Which bones the weapon channel takes: **0..8**, the hip up through both
 * arms, leaving 9..14 — the legs — to whatever is playing underneath.
 *
 * Not a judgement call. `Data/_d3d.dll` builds the pose at 0x10012050 and the
 * split is two hard-coded loop counts: nine bones from the weapon channel
 * starting at keyframe offset +0x20, then six from the primary starting at
 * +0xb0. A keyframe is 2 + 30 + 15×16 bytes, so rotations start at +0x20 and
 * +0xb0 is 0x20 + 9×0x10 — bone 0 and bone 9 exactly, 9 + 6 = 15. When the
 * weapon channel's clip is −1 both halves read the primary, which is the
 * unarmed case.
 *
 * The hip has to be in it, and the aiming clip shows why: its hip carries a
 * yaw of 0.58 rad where an idle's is flat and its head carries −0.68 back
 * against it — a bladed rifle stance with the head turned out of it, three
 * numbers that only add up to "looking where you point" if you take all three.
 */
const OVERLAY_BONES = [1, 2, 3, 4, 5, 6, 7, 8]

/**
 * The bone the upper chain hangs on the hip by, and where its hip's turn goes.
 *
 * The library builds the two halves apart: bones 1..8 on a hip turned by the
 * weapon channel and standing where the primary's stands, then the legs on a hip
 * turned by the primary, and THAT hip is the one drawn (`_d3d.dll`
 * 0x10011ABA..0x10011C40, 0x10011C4E..0x10011DDE; anim/bone-point.md). So nothing
 * of the legs' hip turns the torso. There is one hip here, the drawn one, so the
 * spine takes the drawn hip's turn back out and puts the aim's in: in its own turn,
 * and in where it stands off the hip (`ClipPose.waist`).
 */
export const SPINE = 1

/** One bone's turn on one frame of a clip. */
function frameTurn(clip: ClipFrames, frame: number, bone: number): Quat {
  const at = (frame * BONE_COUNT + bone) * 3
  return fromEulerXYZ(-clip.rotations[at], -clip.rotations[at + 1], -clip.rotations[at + 2])
}

/** Where in a clip `seconds` lands: the frame before, the one after, and how
 * far between them. */
function cursor(clip: ClipFrames, seconds: number): { first: number; second: number; between: number } {
  const last = Math.max(0, clip.frameCount - 1)
  const at = Math.max(0, Math.min(last, seconds * CLIP_FPS))
  const first = Math.floor(at)
  return { first, second: Math.min(last, first + 1), between: at - first }
}

/** One bone, `seconds` into a clip — the two frames it falls between, slerped
 * the short way (three's own keyframe track does exactly this). */
export function turnAt(clip: ClipFrames, bone: number, seconds: number): Quat {
  if (clip.frameCount <= 0) return NO_TURN
  const { first, second, between } = cursor(clip, seconds)
  return slerp(frameTurn(clip, first, bone), frameTurn(clip, second, bone), between)
}

export interface PoseRequest {
  /** What is worn, and how far into it. Null is the bind pose. */
  clip: ClipFrames | null
  seconds: number
  /** The weapon channel laid over the top, held at one point of it — a cursor
   * rather than a playback (lib/game/aim.ts). Null is nothing over. */
  overlay: ClipFrames | null
  /** 0..1 through the overlay. */
  phase: number
}

/** A pig posed, as the skeleton walks it and the renderer writes it. */
export interface ClipPose {
  /** Every bone's own turn, parent-relative: one array of 15. */
  turns: Quat[]
  /** What the SPINE's place off the hip is turned by before the hip turns it: from
   * the drawn hip to the aim's. `NO_TURN` with nothing over. */
  waist: Quat
}

/**
 * The whole pose of one moment: what the skeleton walks (lib/game/skeleton.ts) and
 * what the renderer writes onto its bones. Neither of them decides any of it.
 */
export function clipPose(request: PoseRequest): ClipPose {
  const { clip, seconds, overlay, phase } = request
  const turns: Quat[] = []
  for (let bone = 0; bone < BONE_COUNT; bone++) {
    turns.push(clip ? turnAt(clip, bone, seconds) : NO_TURN)
  }
  if (!overlay || overlay.frameCount <= 0) return { turns, waist: NO_TURN }
  // The overlay is held at a POINT of its clip, so its cursor is a fraction of
  // the whole rather than a time.
  const held = Math.max(0, Math.min(1, phase)) * ((overlay.frameCount - 1) / CLIP_FPS)
  const waist = multiply(inverse(turns[0]), turnAt(overlay, 0, held))
  for (const bone of OVERLAY_BONES) turns[bone] = turnAt(overlay, bone, held)
  turns[SPINE] = multiply(waist, turns[SPINE])
  return { turns, waist }
}
