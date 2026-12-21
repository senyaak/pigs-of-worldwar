// THE LOAD SCREEN's grunt (`pigmap/load-screen.md`, 0x47FCD0) and the overlay
// object it is drawn as (`frontend/display-overlay.md`, 0x4808C0). Every
// expected value is the exe's, cited beside it.

import { test, expect } from '@playwright/test'

import {
  Bearing,
  CrossingBranch,
  CrossingClip,
  DIM_FRAMES,
  Under,
  dimAlpha,
  startCrossing
} from '../src/lib/game/loadingPig/crossing'
import type { CrossingDraw } from '../src/lib/game/loadingPig/crossing'
import {
  EASE_DRAWS,
  NO_CLIP,
  callOverlay,
  drawOverlay,
  frameAt,
  newOverlayObject
} from '../src/lib/game/loadingPig/overlayObject'
import { overlayPose } from '../src/lib/game/loadingPig/overlayPose'
import {
  ALL_PRESENT,
  BACK_TO_FRONTEND_PICTURE,
  BeforeMission,
  TRAINING_GROUND_ID,
  afterBattle,
  beforeMission,
  dimAfterBattle,
  oddSide,
  pickSkin,
  presentAfterBattle
} from '../src/lib/game/loadingPig/when'
import { mapAt, mapId } from '../src/lib/game/missions'
import { BONE_COUNT } from '../src/lib/game/clipPose'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { fromEulerXYZ } from '../src/lib/game/quaternion'

/** A 640-wide screen, the exe's frontend. */
const W = 640

/** Run a crossing at `ms` a frame, the key latched from `keyAt` ms on; every
 * frame it drew, with the ms the routine had run when it was drawn. */
function run(
  branch: CrossingBranch,
  odd: boolean,
  ms = 10,
  keyAt = Infinity
): { at: number; draw: CrossingDraw; phase: string }[] {
  const crossing = startCrossing(branch, W, odd)
  const frames: { at: number; draw: CrossingDraw; phase: string }[] = []
  let at = 0
  for (let guard = 0; guard < 100000; guard++) {
    const draw = crossing.draw()
    if (!draw) return frames
    frames.push({ at, draw, phase: crossing.phase() })
    at += ms
    crossing.advance(ms, at >= keyAt)
  }
  throw new Error('the crossing never ended')
}

const inPhase = (frames: ReturnType<typeof run>, phase: string): ReturnType<typeof run> =>
  frames.filter((frame) => frame.phase === phase)

test('R1: a battle ends — the zero branch over its last frame, unless the game is quit', { tag: '@nodata' }, () => {
  // exe: 0x47E588 — 0x47FCD0(0) after every battle not being quit.
  expect(afterBattle(false)).toBe(CrossingBranch.Over)
  expect(afterBattle(true)).toBeNull()
})

test('a battle ends — the picture dims to 80/255 black over twenty frames first, unless the game is quit', { tag: '@nodata' }, () => {
  // exe: 0x47E47C..0x47E481 — 0x4820E0 after the battle when the quit latch
  // `[g+1]` is clear, ahead of the load screen at 0x47E588 (#730 R2).
  expect(dimAfterBattle(false)).toBe(true)
  expect(dimAfterBattle(true)).toBe(false)
  // exe: 0x48213C..0x482198 — the same dim as the training ground's: black at
  // 4, 8 … 80, one step a picture shown, twenty pictures.
  expect(DIM_FRAMES).toBe(20)
  expect(dimAlpha(1)).toBe(4)
  expect(dimAlpha(DIM_FRAMES)).toBe(0x50)
})

test('R1: the grunt runs in from a random side at z 1000 and stops in the middle', { tag: '@nodata' }, () => {
  for (const odd of [true, false]) {
    const frames = run(CrossingBranch.Over, odd)
    const arrive = inPhase(frames, 'arrive')
    // exe: 0x480391..0x4803A7 (odd), 0x480479..0x480484 (even) — from x
    // ±(W + 200), bearing 0xC00 (−x) or 0x400 (+x), at y −20, z 1000, clip 0.
    expect(arrive[0].draw).toMatchObject({
      x: odd ? W + 200 : -(W + 200),
      y: -20,
      z: 1000,
      bearing: odd ? Bearing.Left : Bearing.Right,
      clip: CrossingClip.Run,
      under: Under.Copy,
      veil: 0
    })
    // exe: 0x48040C..0x480431, 0x4804E5..0x480504 — x = W − t/2 or t/2 − W,
    // the run's phase t·6 & 0xFFF.
    const later = arrive[30]
    expect(later.draw.x).toBe(odd ? W - (later.at - 10) / 2 : (later.at - 10) / 2 - W)
    expect(later.draw.phase).toBe(((later.at - 10) * 6) & 0xfff)
    // …until it crosses the middle: about 2·W ms (0x480466, 0x480541).
    const last = arrive[arrive.length - 1]
    expect(odd ? last.draw.x > 0 : last.draw.x < 0).toBe(true)
    expect(last.at).toBeGreaterThanOrEqual(2 * W - 20)
    expect(last.at).toBeLessThanOrEqual(2 * W)
  }
})

test('R1: it looks around (clip 31) for 585 ms, which no key cuts short', { tag: '@nodata' }, () => {
  const frames = run(CrossingBranch.Over, true, 5, 0)
  const look = inPhase(frames, 'lookHere')
  // exe: 0x48054F..0x4805F4 — clip 31, phase t·7, over past 0xFFF; the key
  // latch is not read in the zero branch.
  expect(look.every(({ draw }) => draw.clip === CrossingClip.LookingAround && draw.z === 1000)).toBe(true)
  expect(look[0].draw.phase).toBe(0)
  expect(look[look.length - 1].draw.phase).toBeLessThanOrEqual(0xfff)
  expect(look.length * 5).toBeGreaterThanOrEqual(585)
  expect(look.length * 5).toBeLessThanOrEqual(595)
})

test('R1: it turns to the camera and runs into it while a black veil rises to whole', { tag: '@nodata' }, () => {
  const frames = run(CrossingBranch.Over, false, 10)
  const come = inPhase(frames, 'comeAtUs')
  const stopped = inPhase(frames, 'lookHere')[0].draw.x
  // exe: 0x480630..0x48064A — bearing 0, clip 0, at the x it stopped at.
  expect(come.every(({ draw }) => draw.bearing === Bearing.Toward && draw.x === stopped)).toBe(true)
  // exe: 0x4806CA..0x4806F5 — z = 1000 − t/2.
  expect(come[20].draw.z).toBe(1000 - (come[20].at - come[0].at - 10) / 2)
  for (const { draw } of come) {
    // exe: 0x480652..0x480666 — under z 367 the veil's alpha is 367 − z,
    // capped at 255; none above it.
    expect(draw.veil).toBe(draw.z < 367 ? Math.min(255, 367 - draw.z) : 0)
    expect(draw.under).toBe(Under.Copy)
  }
  // exe: 0x48072B — over once z, worked out after the frame, is 112 or
  // less; the last frame drawn stands one frame's step short of it, so its
  // veil is a few short of whole (the 255 test at 0x480603 is never what
  // ends it: z 112 is never drawn).
  const last = come[come.length - 1].draw
  expect(last.z).toBeGreaterThan(112)
  expect(last.z - 112).toBeLessThanOrEqual(10 / 2)
  expect(last.veil).toBe(367 - last.z)
})

test('R1: before the training ground, twenty frames of dim first', { tag: '@nodata' }, () => {
  // exe: 0x47E06B, 0x47E8AC with 0x4820E0 before — map 10 dims and runs 0.
  expect(mapId(mapAt(0) ?? '')).toBe(TRAINING_GROUND_ID)
  expect(beforeMission(1, TRAINING_GROUND_ID)).toBe(BeforeMission.Dimmed)
  // exe: 0x48213C..0x482198 — 20 frames at alpha 4, 8 … 80.
  expect(DIM_FRAMES).toBe(20)
  expect(Array.from({ length: DIM_FRAMES }, (_, frame) => dimAlpha(frame + 1))).toEqual(
    Array.from({ length: 20 }, (_, frame) => 4 * (frame + 1))
  )
})

test('R2: before a one-player mission, the world map', { tag: '@nodata' }, () => {
  // exe: 0x47E06B, 0x47E8CA — one player, not map 10: `pigmap\bigmap.bmp`.
  for (let position = 1; position < 26; position++) {
    expect(beforeMission(1, mapId(mapAt(position) ?? ''))).toBe(BeforeMission.WorldMap)
  }
})

test('R2: it fades in close, back to us, over 255 ms of its own alpha', { tag: '@nodata' }, () => {
  const frames = run(CrossingBranch.Picture, true, 1)
  const appear = inPhase(frames, 'appear')
  // exe: 0x47FEEA..0x47FF2E — the first frame at z −100, behind the camera;
  // then z 112, bearing 0x800 (its back), standing (clip 27) at frame 0,
  // over the copy of the old screen.
  expect(appear[0].draw.z).toBe(-100)
  for (const { draw } of appear.slice(1)) {
    expect(draw).toMatchObject({ x: 0, y: -20, z: 112, bearing: Bearing.Away, clip: CrossingClip.Standing, phase: 0 })
    expect(draw.under).toBe(Under.Copy)
  }
  // exe: 0x47FF4F..0x47FF6D — alpha = the ms elapsed, capped 255; the loop
  // ends at 255 (0x47FFB6): 255 ms.
  expect(appear.map(({ draw }) => draw.alpha).slice(1, 6)).toEqual([0, 1, 2, 3, 4])
  expect(appear[appear.length - 1].draw.alpha).toBe(254)
  expect(appear.length).toBe(256)
})

test('R2: the world map comes in behind it and it runs away to z 1000, dropping to y −60', { tag: '@nodata' }, () => {
  const frames = run(CrossingBranch.Picture, true, 4)
  const walk = inPhase(frames, 'walkAway')
  // exe: 0x47FFDA..0x480015 — over the picture, its back to us, the run.
  expect(walk.every(({ draw }) => draw.under === Under.Picture && draw.bearing === Bearing.Away)).toBe(true)
  expect(walk.every(({ draw }) => draw.clip === CrossingClip.Run && draw.alpha === 255)).toBe(true)
  // exe: 0x480029..0x480057 — z = 112 + t/2, y one lower a FRAME to −60.
  expect(walk[0].draw).toMatchObject({ z: 112, y: -20 })
  expect(walk[10].draw).toMatchObject({ z: 112 + (9 * 4) / 2, y: -30 })
  expect(walk[60].draw.y).toBe(-60)
  // exe: 0x48008A — over at z 1000: 1776 ms.
  expect(walk.length * 4).toBeGreaterThanOrEqual(1776)
  expect(walk.length * 4).toBeLessThanOrEqual(1784)
})

test('R2: it looks around, a key cuts that short, and it runs off a random side', { tag: '@nodata' }, () => {
  const whole = run(CrossingBranch.Picture, true, 5)
  const look = inPhase(whole, 'lookAway')
  // exe: 0x4800AF..0x480155 — clip 31 at z 1000, phase t·7, 585 ms.
  expect(look.every(({ draw }) => draw.clip === CrossingClip.LookingAround && draw.z >= 1000)).toBe(true)
  expect(look.length * 5).toBeGreaterThanOrEqual(585)
  // exe: 0x48014D — the key latch ends it the frame after.
  const keyed = run(CrossingBranch.Picture, true, 5, 255 + 1776 + 100)
  expect(inPhase(keyed, 'lookAway').length).toBeLessThan(look.length)

  for (const odd of [true, false]) {
    const leave = inPhase(run(CrossingBranch.Picture, odd, 5), 'leave')
    // exe: 0x48015B..0x4801C8 (odd: +x, bearing 0x400), 0x48024F..0x48029E
    // (even: −x, bearing 0xC00) — x = ±t/2 from 0, clip 0.
    expect(leave[0].draw).toMatchObject({ x: 0, bearing: odd ? Bearing.Right : Bearing.Left, clip: CrossingClip.Run })
    expect(leave[10].draw.x).toBe((odd ? 1 : -1) * ((9 * 5) / 2 | 0))
    // …off the screen at ±(W + 200): 2·(W + 200) ms.
    expect(leave.length * 5).toBeGreaterThanOrEqual(2 * (W + 200))
    expect(leave.length * 5).toBeLessThanOrEqual(2 * (W + 200) + 10)
    expect(leave.every(({ draw }) => draw.under === Under.Picture)).toBe(true)
  }
})

test('R3: on the way back to the front end, the same over pigbkpc1', { tag: '@nodata' }, () => {
  // exe: 0x47E804..0x47E809 — `language\tims\pigbkpc1.bmp` (0x4D2070).
  expect(BACK_TO_FRONTEND_PICTURE).toBe('pigbkpc1')
})

test('R4: a game of more than one player shows none before its mission', { tag: '@nodata' }, () => {
  // exe: 0x47E05C, 0x47E8C3 fall through for `[0x5206F0]` ≠ 1.
  for (const players of [2, 3, 4]) {
    expect(beforeMission(players, TRAINING_GROUND_ID)).toBe(BeforeMission.None)
    expect(beforeMission(players, mapId(mapAt(5) ?? ''))).toBe(BeforeMission.None)
  }
})

test("R5: the grunt wears the player's own skin, or a loaded one", { tag: '@nodata' }, () => {
  // exe: 0x47FD08..0x47FD22 — one player not quitting: its own.
  expect(pickSkin(3, 4, ALL_PRESENT)).toBe(4)
  // exe: 0x47FCDD..0x47FD04 — else rand() % 6…
  expect(pickSkin(9, null, ALL_PRESENT)).toBe(3)
  // …stepped up past every skin not loaded, Lard included, wrapping 6 → 0
  // (0x47FD2F..0x47FD5D). After a battle Lard stays loaded: its word is
  // past the three dwords the clear covers (0x486047..0x486058).
  const afterBritishAmerican = presentAfterBattle([0, 1])
  expect(afterBritishAmerican).toEqual([true, true, false, false, false, false, true])
  expect(pickSkin(1, null, afterBritishAmerican)).toBe(1)
  expect(pickSkin(2, null, afterBritishAmerican)).toBe(6)
  expect(pickSkin(0, null, presentAfterBattle([1, 2]))).toBe(1)
  // The side: rand() % 2 odd (0x48016B, 0x480396).
  expect(oddSide(7)).toBe(true)
  expect(oddSide(8)).toBe(false)
})

test('R5: a new movement eases in over four drawn frames; a first appearance from the run cycle', { tag: '@nodata' }, () => {
  // exe: display-overlay.md § The object — a new object: clip 0, frame 0,
  // the counts 4, `+0x28` set, the weapon's kept clip 0.
  const object = newOverlayObject()
  // The named branch's first clip, 27, on a new object: blends from clip 0
  // frame 0 at 1/4, 2/4, 3/4, 4/4; the fifth draw is plain
  // (dll 0x10011EC1..0x10011EE7, 0x10012050; `[0x1002ECA8]` = 4).
  const weights: number[] = []
  for (let draw = 0; draw < EASE_DRAWS + 1; draw++) {
    callOverlay(object, CrossingClip.Standing, 0, 40)
    const pose = drawOverlay(object)
    if (pose.blend) {
      expect(pose.kept).toEqual({ clip: 0, frame: 0 })
      expect(pose.upperKept).toEqual({ clip: 0, frame: 0 })
      weights.push(pose.weight)
    } else weights.push(1 + 1)
  }
  expect(weights).toEqual([0.25, 0.5, 0.75, 1, 2])

  // A change of clip (27 → 0) eases from the old clip's frame, frozen.
  callOverlay(object, CrossingClip.Run, 2048, 20)
  const change = drawOverlay(object)
  expect(change).toEqual({
    blend: true,
    weight: 0.25,
    kept: { clip: CrossingClip.Standing, frame: 0 },
    now: { clip: CrossingClip.Run, frame: 10 },
    upperKept: { clip: CrossingClip.Standing, frame: 0 }
  })

  // The zero branch after a battle: a new object in clip 0 blends nothing —
  // the weapon channel settles at the primary's weight, which is 1
  // (dll 0x10011EEC..0x10011EF5, 0x100120DA..0x100120E8).
  const fresh = newOverlayObject()
  callOverlay(fresh, CrossingClip.Run, 0, 20)
  const first = drawOverlay(fresh)
  expect(first.blend && first.weight).toBe(1)
  for (let draw = 0; draw < EASE_DRAWS; draw++) {
    callOverlay(fresh, CrossingClip.Run, 0, 20)
    drawOverlay(fresh)
  }
  expect(fresh.weaponKept).toBe(NO_CLIP)
  callOverlay(fresh, CrossingClip.Run, 0, 20)
  expect(drawOverlay(fresh).blend).toBe(false)
})

test('R5: the frame is frame count × phase / 4095, and past a clip reads the next', { tag: '@nodata' }, () => {
  // exe: 0x480B5B..0x480B84.
  expect(frameAt(20, 0)).toBe(0)
  expect(frameAt(20, 2048)).toBe(10)
  expect(frameAt(20, 4094)).toBe(19)
  expect(frameAt(20, 4095)).toBe(20)

  /** Two one-bone-turn clips laid end to end, each frame's bone 0 turned
   * about x by its own number. */
  const clip = (frames: number, from: number): ClipFrames => {
    const rotations = new Float32Array(frames * BONE_COUNT * 3)
    for (let frame = 0; frame < frames; frame++) rotations[frame * BONE_COUNT * 3] = from + frame
    return { frameCount: frames, rotations, roots: new Float32Array(frames * 3).fill(-100) }
  }
  const clips = [clip(3, 0), clip(2, 10)]
  // dll 0x10011FD1..0x10011FF3 — clip 0's "frame 3" is clip 1's frame 0.
  const past = overlayPose(clips, { blend: false, now: { clip: 0, frame: 3 } })
  const want = fromEulerXYZ(-10, 0, 0)
  for (const axis of ['x', 'y', 'z', 'w'] as const) expect(past.turns[0][axis]).toBeCloseTo(want[axis], 9)
  expect(past.root).toEqual({ x: -100, y: -100, z: -100 })
  // dll 0x10012149..0x1001223D — a blend takes each angle kept + (now −
  // kept)·w, bone by bone, no short way round.
  const half = overlayPose(clips, {
    blend: true,
    weight: 0.5,
    kept: { clip: 0, frame: 0 },
    now: { clip: 0, frame: 2 },
    upperKept: { clip: 0, frame: 0 }
  })
  expect(half.turns[0].x).toBeCloseTo(fromEulerXYZ(-1, 0, 0).x, 6)
})
