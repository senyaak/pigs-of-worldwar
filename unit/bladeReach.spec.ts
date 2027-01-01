// PHASE 002 (domain) — how far each blade reaches and where the hardest swing
// throws a pig (#749). Pure, no Electron, no installation.
//
// `weapons/melee.md` § How far each blade reaches and § Where the throw lands. The
// same reaches off the installed game's own clips are
// `e2e/000/proving-bench-blades.spec.ts`; here the blade's points are the note's
// table, so what is on trial is the strikes, the frames they are measured on and the
// box round the points.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createAnim } from '../src/lib/game/anim'
import { createBonePose } from '../src/lib/game/bonePose'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { chargeLanding } from '../src/lib/game/falling'
import type { Pig } from '../src/lib/game/game'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { meleeOf } from '../src/lib/game/melee'
import type { ClipFrame, Point, Pose } from '../src/lib/game/pose'
import { createStrikes } from '../src/lib/game/strikes'
import { flingVelocity } from '../src/lib/game/tumble'
import { terrain } from './fixture'

const TROTTER = 1
const KNIFE = 2
const BAYONET = 3
const SWORD = 4
const CATTLE_PROD = 5

/** A point off the swinger's middle: ahead of it, up, and to the hand's side. */
type Off = readonly [number, number, number]

/** Where the hand and each blade's tip are on the frames the strikes measure.
 * exe: weapons/melee.md § How far each blade reaches, to the thousandth
 * (`weapons/blade-reach.py` works them out): the knife's reach hangs on the last tenth. */
const HAND: Record<number, Off> = {
  18: [53.742, 11.37, -83.219],
  19: [87.309, 28.643, -52.146],
  20: [95.006, 54.538, 49.689],
  10: [-56.366, -23.832, 84.134],
  11: [-18.296, -29.322, 70.934],
  12: [19.45, -24.998, 34.857],
  13: [22.202, -0.481, 23.824]
}
const THRUST: Record<number, Off> = {
  10: [143.085, -129.001, 136.24],
  11: [212.349, -47.569, 65.835],
  12: [229.107, 46.528, -32.104],
  13: [177.661, 147.18, -63.267]
}
const TIP: Record<number, Record<number, Off>> = {
  [TROTTER]: { 18: [41.897, -1.767, -129.986], 19: [103.785, 22.328, -98.929], 20: [143.029, 67.961, 46.004] },
  [KNIFE]: { 18: [-35.351, -46.504, -81.817], 19: [20.757, -35.693, -104.306], 20: [134.859, 17.3, -41.493] },
  [BAYONET]: THRUST,
  [SWORD]: { 18: [-132.447, -102.441, -68.24], 19: [-59.158, -100.738, -150.389], 20: [164.409, -23.072, -142.675] },
  [CATTLE_PROD]: THRUST
}

/** Clip 21 is 48 frames long and clip 22 is 36 (exe: `melee.md`, the records at 0x1002C770). */
const CLIPS = Array.from({ length: 100 }, (_, index) => ({ frameCount: index === 21 ? 48 : 36 }))

const pigAt = (id: number, x: number, z: number, heading = 0, skill: number | null = null): Pig =>
  ({
    id,
    name: `PIG ${id}`,
    holding: skill,
    carrying: skill === null ? [] : [{ skill, amount: 99 }],
    position: { x, y: 0, z },
    body: NO_BODY,
    heading,
    health: 100,
    hidden: false,
    gone: false
  }) as unknown as Pig

/** One whole swing, facing `heading`, at pigs stood straight ahead, one to every unit up
 * to 600: the frames the strikes asked the pose for, and how far off the farthest pig
 * struck stood. */
function swing(skill: number, heading: number): { frames: ClipFrame[]; reach: number } {
  const swinger = pigAt(0, 0, 0, heading, skill)
  const targets = Array.from({ length: 600 }, (_, at) => pigAt(at + 1, Math.sin(heading) * (at + 1), Math.cos(heading) * (at + 1)))
  const frames: ClipFrame[] = []
  const whole = meleeOf(skill)?.reach.z ?? 0
  const pose: Pose = {
    boneToWorld(_pig, _bone, offset, on) {
      if (on === undefined) throw new Error('a strike is measured on a frame of its clip')
      if (offset.z === whole) frames.push(on)
      const hand = HAND[on.frame]
      const tip = TIP[skill][on.frame]
      const along = offset.z / whole
      const [fore, up, side] = [0, 1, 2].map((axis) => hand[axis] + (tip[axis] - hand[axis]) * along)
      return {
        x: fore * Math.sin(heading) - side * Math.cos(heading),
        y: -up,
        z: fore * Math.cos(heading) + side * Math.sin(heading)
      }
    }
  }
  let reach = 0
  const strikes = createStrikes(
    { pigs: () => [swinger, ...targets], targets: [], present: () => true, training: false, pose, clips: CLIPS },
    (event) => {
      if (event.kind === 'damaged' && event.pig !== undefined) reach = Math.max(reach, event.pig)
    }
  )
  strikes.begin(swinger)
  for (let step = 0; step < 200 && strikes.running(); step++) strikes.update(FRAME_SECONDS, swinger)
  return { frames, reach }
}

// exe: weapons/melee.md, 0x475C6A..0x475E69; `best` over the whole degrees, as
// `weapons/blade-reach.py` walks them.
const REACHES = [
  { skill: TROTTER, name: '1 TROTTER', axis: 312, best: 377 },
  { skill: KNIFE, name: '2 KNIFE', axis: 303, best: 399 },
  { skill: BAYONET, name: '3 BAYONET', axis: 398, best: 465 },
  { skill: SWORD, name: '4 SWORD', axis: 333, best: 465 },
  { skill: CATTLE_PROD, name: '5 CATTLE PROD', axis: 398, best: 465 }
]
for (const { skill, name, axis, best } of REACHES) {
  test(`${name} reaches ${axis} ahead along a map axis, ${best} on its best diagonal`, { tag: '@nodata' }, () => {
    expect(swing(skill, 0).reach).toBe(axis)
    // The box lies on the world's axes, so the facings between two of them reach further.
    const quarter = Array.from({ length: 91 }, (_, degrees) => swing(skill, (degrees * Math.PI) / 180).reach)
    expect(Math.max(...quarter)).toBe(best)
  })
}

test('clip 21 strikes three times, on frames 18 to 20; clip 22 four, on 10 to 13', { tag: '@nodata' }, () => {
  // exe: weapons/melee.md, 0x475A21, 0x46F9D6 — the frame drawn last; 0x473498 — one
  // event a step.
  for (const skill of [TROTTER, KNIFE, SWORD])
    expect(swing(skill, 0).frames, `${skill}`).toEqual([18, 19, 20].map((frame) => ({ clip: 21, frame })))
  for (const skill of [BAYONET, CATTLE_PROD])
    expect(swing(skill, 0).frames, `${skill}`).toEqual([10, 11, 12, 13].map((frame) => ({ clip: 22, frame })))
})

test('a pose asked for on a frame is that frame whole, whatever the pig wears', { tag: '@nodata' }, () => {
  // exe: anim/bone-point.md, 0x4410A0 — no step between two frames, and the weapon
  // channel is off a swing (0x46971A).
  const BONES = 15
  const clip: ClipFrames = { frameCount: 30, rotations: new Float32Array(30 * BONES * 3) }
  // A quarter turn about the model's side axis on frame 12 alone.
  clip.rotations[12 * BONES * 3 + 2] = Math.PI / 2
  const skeleton = Array.from({ length: BONES }, (_, index) => ({ parentIndex: Math.max(0, index - 1), x: 0, y: 0, z: 0 }))
  const anim = createAnim([clip])
  const pig = pigAt(1, 0, 0)
  anim.playOnce(pig, 0)
  anim.update(12.5 * FRAME_SECONDS)
  anim.overlay(pig, 0, 0.9)
  const pose = createBonePose({ skeleton, clips: [clip], anim })
  const at = (frame: number): Point => pose.boneToWorld(pig, 5, { x: 100, y: 0, z: 0 }, { clip: 0, frame })!
  // Half as long in the world: exe, anim/bone-point.md, 0x10011A99, 0x10011A9F.
  expect(Math.abs(at(12).y)).toBeCloseTo(50, 4)
  for (const frame of [11, 13]) {
    expect(at(frame).y).toBeCloseTo(0, 4)
    expect(at(frame).z).toBeCloseTo(50, 4)
  }
})

test('a pose asked for on a frame stands on a whole place', { tag: '@nodata' }, () => {
  // exe: anim/bone-point.md § The model's own matrix, 0x44116F, 0x4411B1 — the body's x
  // and z, each fraction cut off toward nought, before the bone is put on them.
  const clip: ClipFrames = { frameCount: 1, rotations: new Float32Array(15 * 3) }
  const skeleton = Array.from({ length: 15 }, (_, index) => ({ parentIndex: Math.max(0, index - 1), x: 0, y: 0, z: 0 }))
  const pose = createBonePose({ skeleton, clips: [clip], anim: createAnim([clip]) })
  const pig = pigAt(1, -7.9, 100.9)
  const at = (on?: ClipFrame): Point => pose.boneToWorld(pig, 5, { x: 100, y: 0, z: 0 }, on)!
  expect(at({ clip: 0, frame: 0 }).x).toBeCloseTo(-7, 4)
  expect(at({ clip: 0, frame: 0 }).z).toBeCloseTo(150, 4)
  // The pose the pig wears stays where the pig is.
  expect(at().x).toBeCloseTo(-7.9, 4)
  expect(at().z).toBeCloseTo(150.9, 4)
})

test('the prod throws a pig 2317 over level ground in 26 steps, and the landing costs nothing', { tag: '@nodata' }, () => {
  const ground = terrain(() => 0)
  const thrown = createLocomotion(ground, 0, 0, 0)
  const knock = meleeOf(CATTLE_PROD)?.knockback ?? 0
  thrown.airborne = { ...flingVelocity(fromExeSpeed(knock), 0), bouncing: true, pushIn: null, hurled: true }
  let steps = 0
  while (thrown.impact === null && steps < 100) {
    updateLocomotion(thrown, ground, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
    steps++
  }
  // exe: weapons/melee.md § Where the throw lands (`weapons/blade-throw.py`).
  expect(steps).toBe(26)
  expect(Math.round(thrown.z)).toBe(2317)
  // …at 125, under the 200 a fall has to pass (0x477282).
  expect(Math.trunc((thrown.impact?.speed ?? 0) / fromExeSpeed(1))).toBe(125)
  const pig = pigAt(1, 0, 0)
  const said: string[] = []
  chargeLanding(pig, thrown, false, (event) => said.push(event.kind))
  expect(pig.health).toBe(100)
  expect(said).not.toContain('damaged')
})
