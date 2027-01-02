// PHASE 002 (domain) — #1918: THE TORSO OF A PIG THAT AIMS goes by the aim's clip
// alone, and its legs by the clip they play. Pure.
//
// `[exe]` `anim/bone-point.md` (the disasm repo): bones 1..8 hang on a hip turned by
// the weapon channel (`_d3d.dll` 0x10011ABA..0x10011C40) and standing where the
// primary's keyframe has it (0x10011B05..0x10011B5F); bones 9..14 on the hip turned
// by the primary, which is the one drawn (0x10011C4E..0x10011DDE). So an upper bone
// stands as it does in a pig that wears the aim's clip whole.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import type { Bone } from '../src/lib/formats/hir'
import { createAnim } from '../src/lib/game/anim'
import { createBonePose } from '../src/lib/game/bonePose'
import { birthOffset } from '../src/lib/game/bullets'
import { BONE_COUNT, clipPose, rootAt } from '../src/lib/game/clipPose'
import type { ClipFrames, ClipPose, PoseRequest } from '../src/lib/game/clipPose'
import { clipSeconds } from '../src/lib/game/clips'
import type { Pig } from '../src/lib/game/game'
import { HAND_BONE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { turn } from '../src/lib/game/quaternion'
import { poseSkeleton } from '../src/lib/game/skeleton'
import type { Joint } from '../src/lib/game/skeleton'
import { SKILL } from '../src/lib/game/skills'
import { createPoseBones } from '../src/renderer/src/three/poseBones'

/** The chain of `Chars/pig.hir`: who hangs on whom (the offsets are this spec's). */
const PARENTS = [0, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 10, 0, 12, 13]
const SKELETON: Bone[] = PARENTS.map((parentIndex, bone) =>
  bone === 0 ? { parentIndex, x: 0, y: 0, z: 0 } : { parentIndex, x: 3 * bone, y: bone < 9 ? -40 : 40, z: 50 - 7 * bone }
)
const UPPER = [1, 2, 3, 4, 5, 6, 7, 8]
const LEGS = [9, 10, 11, 12, 13, 14]

/** A clip whose every bone has a turn of its own, other ones in each frame. */
const clipOf = (frames: number, seed: number, roots: number[] = []): ClipFrames => ({
  frameCount: frames,
  rotations: Float32Array.from({ length: frames * BONE_COUNT * 3 }, (_, k) => Math.sin(seed + k * 1.7)),
  roots: Float32Array.from({ length: frames * 3 }, (_, k) => roots[k] ?? 0)
})
/** What the legs play: its hip turns every way, and its body rises and comes forward. */
const WALK = clipOf(5, 1, [0, 0, 0, 4, -6, 0, 8, -12, 0, 4, -6, 0, 0, 0, 0])
const AIM = clipOf(65, 2)

const walking = (seconds: number, phase: number): PoseRequest => ({ clip: WALK, seconds, overlay: AIM, phase })
const wornWhole = (clip: ClipFrames, seconds: number): ClipPose => clipPose({ clip, seconds, overlay: null, phase: 0 })
const MOMENTS = [0, 0.05, 0.1].flatMap((seconds) => [0, 0.5, 0.9].map((phase) => ({ seconds, phase })))

/** A joint, and the three ways its frame points. */
const spots = ({ at, facing }: Joint): Point[] =>
  [{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 0, y: 100, z: 0 }].map((off) => {
    const { x, y, z } = turn(facing, off)
    return { x: at.x + x, y: at.y + y, z: at.z + z }
  })

function expectSame(got: Point[], want: Point[], what: string): void {
  got.forEach((point, k) => {
    for (const axis of ['x', 'y', 'z'] as const) expect(point[axis], `${what}, ${k}${axis}`).toBeCloseTo(want[k][axis], 3)
  })
}

test('R1: the torso and the arms stand as the aim’s clip alone has them, whatever the legs’ hip does', { tag: '@nodata' }, () => {
  // exe: _d3d.dll 0x10011ABA — and the spine's own place off the hip with them (0x10011C21).
  for (const { seconds, phase } of MOMENTS) {
    const aimed = poseSkeleton(SKELETON, clipPose(walking(seconds, phase)))
    const alone = poseSkeleton(SKELETON, wornWhole(AIM, phase * clipSeconds({ ...AIM, frameCount: AIM.frameCount - 1 })))
    for (const bone of UPPER) expectSame(spots(aimed[bone]), spots(alone[bone]), `bone ${bone} at ${seconds}, ${phase}`)
  }
})

test('the legs and the hip stand as their own clip has them', { tag: '@nodata' }, () => {
  // exe: _d3d.dll 0x10011C4E..0x10011DDE.
  for (const { seconds, phase } of MOMENTS) {
    const aimed = poseSkeleton(SKELETON, clipPose(walking(seconds, phase)))
    const alone = poseSkeleton(SKELETON, wornWhole(WALK, seconds))
    for (const bone of [0, ...LEGS]) expectSame(spots(aimed[bone]), spots(alone[bone]), `bone ${bone} at ${seconds}, ${phase}`)
  }
})

test('R2, R3: the hand, and the round born beside it, move with the body of the legs’ clip and no other way', { tag: '@nodata' }, () => {
  const clips = [WALK, AIM]
  const pig = { position: { x: 1000, y: -50, z: 300 }, heading: 0, body: { footOffset: 0 } } as unknown as Pig
  const row = birthOffset(SKILL.RIFLE)
  if (row === null) throw new Error('no row for the rifle')
  const bornAt = (seconds: number): Point => {
    const anim = createAnim(clips)
    anim.setClip(pig, 0)
    anim.update(seconds)
    anim.overlay(pig, 1, 0.5)
    const born = createBonePose({ skeleton: SKELETON, clips, anim }).boneToWorld(pig, HAND_BONE, row)
    if (born === null) throw new Error('nothing posed')
    return born
  }
  const first = bornAt(0)
  for (const seconds of [0.02, 0.05, 0.08]) {
    const born = bornAt(seconds)
    const root = rootAt(WALK, seconds)
    expect(root.y, 'the body does move').not.toBe(0)
    // exe: _d3d.dll 0x10011B05..0x10011B5F — half the root's own move, its x along the
    // way the pig faces (+z at heading 0), and nothing of that clip's turns.
    expect(born.x - first.x, `side at ${seconds}`).toBeCloseTo(0, 6)
    expect(born.y - first.y, `height at ${seconds}`).toBeCloseTo(root.y / 2, 6)
    expect(born.z - first.z, `forward at ${seconds}`).toBeCloseTo(root.x / 2, 6)
  }
})

test('the pig is drawn in the pose the rules measure', { tag: '@nodata' }, () => {
  const bones = SKELETON.map(({ x, y, z }) => {
    const bone = new THREE.Bone()
    bone.position.set(x, y, z)
    return bone
  })
  SKELETON.forEach(({ parentIndex }, k) => k > 0 && bones[parentIndex].add(bones[k]))
  const wear = createPoseBones(bones)
  // Each after the other on the same bones, and the last with nothing over the top.
  for (const { seconds, phase } of [...MOMENTS, { seconds: 0.05, phase: null }]) {
    const pose = phase === null ? wornWhole(WALK, seconds) : clipPose(walking(seconds, phase))
    const root = rootAt(WALK, seconds)
    wear(pose, root)
    bones[0].updateMatrixWorld(true)
    poseSkeleton(SKELETON, pose, root).forEach((joint, k) => {
      const drawn = [[0, 0, 0], [100, 0, 0], [0, 100, 0]].map(([x, y, z]) => bones[k].localToWorld(new THREE.Vector3(x, y, z)))
      expectSame(drawn, spots(joint), `bone ${k} at ${seconds}, ${phase}`)
    })
  }
})
