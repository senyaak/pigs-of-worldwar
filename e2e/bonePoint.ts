// WHERE A POINT OFF A PIG'S BONE IS, worked out from the clip and the skeleton as
// the exe does it, apart from the engine's own pose (lib/game/bonePose.ts): what a
// spec holds a muzzle, a puff or a blade to.
//
// `anim/bone-point.md` in the disasm repo. A bone's turn is `Rx(−x)·Ry(−y)·Rz(−z)`
// of the keyframe's three angles (0x100107A0), a child's offset and turn go through
// its parent's (0x10010910), and the whole comes out at HALF size (0x1002ECB0,
// 0x1002ED3C). The skeleton and the clip are the installed game's (pig.HIR,
// MCAP.MAD), read by lib/formats.

import type { Bone } from '../src/lib/formats/hir'
import type { WornClip } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { ClipFrames } from '../src/lib/game/clipPose'
import type { Point } from '../src/lib/game/pose'

/** A point in the model's own space, at the world's size: +x the way it faces, +y
 * down, off its hip. The clip's own offset of the whole body, the keyframe's head
 * (lib/game/clipPose.ts, `rootAt`), is not in it. */
export type ModelPoint = Point

/** A 3×3, by rows. */
type Matrix = [Point, Point, Point]

/** exe: both of the library's scale arrays are 0.5 for every model. */
const HALF = 0.5

/** Bones to a keyframe, angles to a bone. */
const BONES = 15
const AXES = 3

const turned = ([a, b, c]: Matrix, v: Point): Point => ({
  x: a.x * v.x + a.y * v.y + a.z * v.z,
  y: b.x * v.x + b.y * v.y + b.z * v.z,
  z: c.x * v.x + c.y * v.y + c.z * v.z
})

const about = {
  x: (a: number, v: Point): Point => turned([{ x: 1, y: 0, z: 0 }, { x: 0, y: Math.cos(a), z: -Math.sin(a) }, { x: 0, y: Math.sin(a), z: Math.cos(a) }], v),
  y: (a: number, v: Point): Point => turned([{ x: Math.cos(a), y: 0, z: Math.sin(a) }, { x: 0, y: 1, z: 0 }, { x: -Math.sin(a), y: 0, z: Math.cos(a) }], v),
  z: (a: number, v: Point): Point => turned([{ x: Math.cos(a), y: -Math.sin(a), z: 0 }, { x: Math.sin(a), y: Math.cos(a), z: 0 }, { x: 0, y: 0, z: 1 }], v)
}

/** `row` off `bone` on one whole frame: turned by the bone and moved by its offset,
 * then the same by its parent, up to the root. */
function onFrame(skeleton: Bone[], clip: ClipFrames, frame: number, bone: number, row: Point): ModelPoint {
  let at = row
  let own = bone
  for (;;) {
    const angle = (frame * BONES + own) * AXES
    const [x, y, z] = clip.rotations.subarray(angle, angle + AXES)
    const spun = about.x(-x, about.y(-y, about.z(-z, at)))
    const { x: dx, y: dy, z: dz, parentIndex } = skeleton[own]
    at = { x: spun.x + dx, y: spun.y + dy, z: spun.z + dz }
    if (own === 0) return { x: at.x * HALF, y: at.y * HALF, z: at.z * HALF }
    own = parentIndex
  }
}

/** What a pig is posed by: the game's files, and how far into the clip it is. */
export interface Posed {
  skeleton: Bone[]
  clip: ClipFrames
  worn: Pick<WornClip, 'elapsed' | 'once'>
}

/** Where `row` off `bone` is: straight between the two whole frames the clip is
 * between. A clip played once holds its last. */
export function bonePoint({ skeleton, clip, worn }: Posed, bone: number, row: Point): ModelPoint {
  const last = clip.frameCount - 1
  const frames = worn.elapsed * CLIP_FPS
  const cursor = Math.min(last, worn.once ? frames : frames % clip.frameCount)
  const first = Math.floor(cursor)
  const before = onFrame(skeleton, clip, first, bone, row)
  const after = onFrame(skeleton, clip, Math.min(last, first + 1), bone, row)
  const between = cursor - first
  const mix = (a: number, b: number): number => a + (b - a) * between
  return { x: mix(before.x, after.x), y: mix(before.y, after.y), z: mix(before.z, after.z) }
}
