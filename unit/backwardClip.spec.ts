// PHASE 002 (domain) — #766: A CLIP RUN BACKWARDS, as a burst's turn to the left
// runs the shooter's: the pose the rules measure, the pose drawn and the face.
//
// `[exe]`: `weapons/fire/burst.md` § What the pig wears in the disasm repo — the
// clip is put on at the cursor 0xFFF and goes down from there (0x46C3C2..0x46C406),
// and what is drawn is the cursor `& 0xFFF` (0x46FAAA).

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { createAnim } from '../src/lib/game/anim'
import { createBonePose } from '../src/lib/game/bonePose'
import { BONE_COUNT } from '../src/lib/game/clipPose'
import type { ClipFrames, ClipPose } from '../src/lib/game/clipPose'
import { CLIP_FPS } from '../src/lib/game/clips'
import { FACE_FILES } from '../src/lib/game/face/art'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Quat } from '../src/lib/game/quaternion'
import type { PigShot } from '../src/lib/game/snapshot'
import { createFaces } from '../src/renderer/src/three/faces'
import type { Squad } from '../src/renderer/src/three/squad'
import { createWear } from '../src/renderer/src/three/wear'

const FRAME = 1 / CLIP_FPS
const LONG = 13
/** A clip whose every bone turns a tenth further each frame, and whose body rises. */
const CLIP: ClipFrames = {
  frameCount: LONG,
  rotations: Float32Array.from({ length: LONG * BONE_COUNT * 3 }, (_, k) => Math.floor(k / (BONE_COUNT * 3)) / 10),
  roots: Float32Array.from({ length: LONG * 3 }, (_, k) => (k % 3 === 1 ? Math.floor(k / 3) * 10 : 0))
}
const SKELETON: Bone[] = Array.from({ length: BONE_COUNT }, (_, k) => ({ parentIndex: k - 1, x: 0, y: -10, z: 5 }))

const onePig = (): Pig =>
  new Game({ players: [{ name: 'A', pigNames: ['one'] }], spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }] }).players[0].pigs[0]

/** Driven back by `frames` from the clip's end, and worn forwards to that place. */
const bothWays = (frames: number): [ReturnType<typeof createAnim>, ReturnType<typeof createAnim>, Pig] => {
  const [back, on] = [createAnim([CLIP]), createAnim([CLIP])]
  const pig = onePig()
  // The first frame only puts it on, a phase short of the end.
  back.drive(pig, 0, -1, FRAME)
  for (let k = 0; k < frames; k++) back.drive(pig, 0, -1, FRAME)
  on.setClip(pig, 0)
  on.update((LONG - frames - LONG / 4096) * FRAME)
  return [back, on, pig]
}

test('the pose of a clip run backwards is the pose of the place it has come to', { tag: '@nodata' }, () => {
  for (const frames of [3, 9]) {
    const [back, on, pig] = bothWays(frames)
    const at = [back, on].map((anim) => createBonePose({ skeleton: SKELETON, clips: [CLIP], anim }).boneToWorld(pig, 12, { x: 10, y: 0, z: 0 }))
    for (const axis of ['x', 'y', 'z'] as const) expect(at[0]?.[axis], `${frames} back, ${axis}`).toBeCloseTo(at[1]?.[axis] ?? NaN, 6)
  }
})

/** The snapshot's row of a pig wearing this, as far as the drawing here reads it. */
const shotOf = (anim: ReturnType<typeof createAnim>, pig: Pig): PigShot => {
  const { index, once, elapsed, revision } = anim.wornBy(pig)
  return { id: pig.id, clip: index, clipOnce: once, clipElapsed: elapsed, clipRevision: revision, overlay: -1, overlayPhase: 0, health: 50, poisoned: false, mad: false } as unknown as PigShot
}

test('…and so it is drawn', { tag: '@nodata' }, () => {
  const [back, on, pig] = bothWays(5)
  const drawn: { turns: Quat[]; lift: { x: number; y: number; z: number } }[] = []
  const squad = { of: () => ({ pose: ({ turns }: ClipPose, lift: { x: number; y: number; z: number }) => void drawn.push({ turns, lift }) }) } as unknown as Squad
  const wear = createWear(squad, [CLIP])
  for (const anim of [back, on]) wear.apply([shotOf(anim, pig)], 0)
  expect(drawn[0].lift.y).toBeCloseTo(drawn[1].lift.y, 6)
  expect(drawn[0].turns[12].w).toBeCloseTo(drawn[1].turns[12].w, 6)
  // Eight frames up of ten each: a place inside the clip, not its first frame.
  expect(drawn[0].lift.y).toBeGreaterThan(70)
})

test('a face is rolled when a clip is put on, not as one runs backwards', { tag: '@nodata' }, () => {
  const pig = onePig()
  let rolls = 0
  const squad = { of: () => ({ pig, nation: 0, wearFace: () => {} }) } as unknown as Squad
  const art = FACE_FILES.map((name) => ({ name, width: 1, height: 1, rgba: new Uint8Array(4) }))
  const faces = createFaces(squad, art, () => {
    rolls++
    return 0.5
  })
  const anim = createAnim([CLIP, CLIP])
  /** The rolls one draw takes, with no battle time run, so no blink of its own. */
  const drawn = (): number => {
    const before = rolls
    faces.draw([shotOf(anim, pig)], 0, new Set())
    return rolls - before
  }
  anim.drive(pig, 0, -1, FRAME)
  expect(drawn()).toBeGreaterThan(0)
  for (let k = 0; k < 20; k++) {
    anim.drive(pig, 0, -1, FRAME)
    expect(drawn(), `frame ${k}`).toBe(0)
  }
  // exe: anim/faces.md, 0x471F41 — every clip start rolls it, the same clip's too.
  anim.playOnce(pig, 1)
  expect(drawn()).toBeGreaterThan(0)
  anim.playOnce(pig, 1)
  expect(drawn()).toBeGreaterThan(0)
  faces.dispose()
})
