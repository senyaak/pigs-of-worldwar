// PHASE 002 (domain) — #1463: THE CAMERA AS A MADNESS CANISTER ENDS.
//
// `weapons/madness-camera.md` in the disasm repo: the ride round the canister hands
// over to mode 2 where it stands, with the last mad pig for its subject, at the pop
// (0x432D22) or, a pig caught, as it goes under (0x437D82). Whole headless battles;
// the ride itself is the screen's (unit/rideCircle.spec.ts), so where it stands is
// what the screen told, `setLens`. Nobody caught at the pop is
// unit/shotCamera.spec.ts, R1.5. lib/game/shotCamera.ts, lib/game/blastCamera.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBlastCamera } from '../src/lib/game/blastCamera'
import type { BlastCamera } from '../src/lib/game/blastCamera'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { Game } from '../src/lib/game/game'
import type { TargetPose } from '../src/lib/game/homingAim'
import { STILL_STICK } from '../src/lib/game/stick'
import { bearingPitch } from '../src/lib/game/targetView'
import { LENS, camera, letGo, offTheMark, shotBattle } from './shotBattle'
import type { ShotBattle, ShotBattleSetup } from './shotBattle'

const MADNESS = 25
/** Up at 45 degrees, 4096ths. */
const UP = 0x200
/** Water all over. */
const EVERYWHERE = -Infinity
/** exe: 0x4A187C..0x4A18BF — no camera of mode 2 is under the ground + 0x300. */
const LOWEST = 768
/** One exe frame in the engine's own steps, rounded up. */
const FRAME_STEPS = Math.ceil(FRAME_SECONDS / STEP_SECONDS)
/** Two the canister catches, the second the last on the list, and one it does not. */
const FIELD = [{ x: 2000, z: 3000 }, { x: 2000, z: -2000 }, { x: 9000, z: 9000 }]

const poseOf = (one: ShotBattle): TargetPose => {
  const { blast } = one.now()
  if (blast === null) throw new Error('mode 2 is not up')
  return blast
}

/** A canister let go and the first two of the field caught, told that the ride
 * stands at `lens`. */
const caught = (lens: TargetPose = LENS, setup: ShotBattleSetup = {}): ShotBattle => {
  const one = shotBattle({ others: FIELD, ...setup })
  one.engine.battle.setLens(lens)
  letGo(one, MADNESS, UP)
  one.step()
  one.engine.madness.afflict(one.others[0])
  one.engine.madness.afflict(one.others[1])
  return one
}

const untilMode2 = (one: ShotBattle): void => one.until('mode 2', () => camera(one) === 'mode 2')
const untilDoused = (one: ShotBattle): void =>
  one.until('the splash', () => one.heard.some(({ kind }) => kind === 'doused'))

test.describe('R1 at the pop, a pig caught', () => {
  test('the view starts at the very place and angles the ride left, and only turns while the pig is near', { tag: '@nodata' }, () => {
    const one = caught()
    untilMode2(one)
    // exe: weapons/madness-camera.md § The end — `SetMode(2, 0)` moves nothing
    expect(poseOf(one)).toEqual(LENS)
    const [, last] = one.others
    const before = offTheMark(one, last)
    expect(before).toBeGreaterThan(150)
    // exe: 0x4A165E..0x4A1682 — on the next frame the subject is the pig followed,
    // and the view turns onto it a sixth of the gap (0x4A17DB)
    one.until('the first turn', () => poseOf(one).yaw !== LENS.yaw, 2 * FRAME_SECONDS + STEP_SECONDS)
    expect(Math.abs(offTheMark(one, last) - (before * 5) / 6)).toBeLessThan(15)
    one.step(120)
    expect(offTheMark(one, last)).toBeLessThan(100)
    // exe: 0x4A1533..0x4A154D — no approach within 7000 on the flat
    const { x, z } = last.position
    expect(Math.hypot(x - LENS.camera.x, z - LENS.camera.z)).toBeLessThan(7000)
    expect(poseOf(one).camera).toEqual(LENS.camera)
  })

  test('a ride lower than 768 over the ground is raised to it at once', { tag: '@nodata' }, () => {
    const low: TargetPose = { ...LENS, camera: { ...LENS.camera, y: 300 } }
    const one = caught(low)
    untilMode2(one)
    // exe: 0x4A1877..0x4A18BF — on the pass inside `SetMode`
    expect(poseOf(one)).toEqual({ ...low, camera: { ...low.camera, y: LOWEST } })
  })

  test('the view turns onto the pig from a level look too', { tag: '@nodata' }, () => {
    // exe: 0x4A184B..0x4A1873 — with no pig in the air or walking home, the latch
    // goes up on the opening pass whatever the look, off the code address the pop's
    // sound left (0x43AEF0)
    const one = caught({ ...LENS, yaw: 0, pitch: 0 })
    untilMode2(one)
    const before = offTheMark(one, one.others[1])
    // Looked at within the first frames: a pig that runs past 7000 would start the
    // turning by itself (0x4A1578).
    one.step(10 * FRAME_STEPS)
    expect(offTheMark(one, one.others[1])).toBeLessThan(before / 2)
  })

  test('a pig in the air is followed first, and the mad one once that has come down', { tag: '@nodata' }, () => {
    const one = caught()
    const [first, last, flyer] = one.others
    // The other mad pig is healed: on a hop of its own when the flyer is let go, it
    // would be the next pig in the air to be followed (0x4A0258..0x4A0307).
    one.engine.madness.cure(first.id)
    const canister = one.engine.grenades.all()[0]
    one.until('the last of the fuse', () => one.engine.grenades.at()[0].fuse < 0.3)
    expect(canister.sink).toBeNull()
    one.engine.tumbles.fling(flyer, { vx: 0, vy: -4000, vz: 0 })
    untilMode2(one)
    // exe: 0x4A0258..0x4A0307 — the mode's own pick, before the subject
    one.step(20 * FRAME_STEPS)
    expect(one.engine.tumbles.aloft(flyer)).toBe(true)
    expect(offTheMark(one, flyer)).toBeLessThan(60)
    // exe: 0x4A034C..0x4A0368, 0x4A1668..0x4A1682 — down and slow it is let go, and
    // the subject is still the mad pig
    one.until('the flyer down', () => !one.engine.tumbles.has(flyer))
    one.until('the mad pig', () => offTheMark(one, last) < 100, 6)
  })
})

test('R1 at the pop, nobody caught: a ride lower than 768 is raised, and the view holds there', { tag: '@nodata' }, () => {
  const low: TargetPose = { ...LENS, camera: { ...LENS.camera, y: 300 } }
  const one = shotBattle({ others: FIELD })
  one.engine.battle.setLens(low)
  letGo(one, MADNESS, UP)
  one.step()
  untilMode2(one)
  // exe: weapons/madness-camera.md § Nobody caught
  const raised = { ...low, camera: { ...low.camera, y: LOWEST } }
  expect(poseOf(one)).toEqual(raised)
  one.step(30)
  expect(poseOf(one)).toEqual(raised)
})

test.describe('R1 a canister the water takes', () => {
  test('a pig caught: mode 2 at once, and the end of the sink changes nothing', { tag: '@nodata' }, () => {
    // The caught stand on the shore; the throw goes out along +z.
    const one = caught(LENS, { shore: 500, others: [{ x: 3000, z: -1500 }, { x: 2000, z: -2000 }, { x: 9000, z: -9000 }] })
    untilDoused(one)
    expect(camera(one)).toBe(`ride ${MADNESS}`)
    one.step()
    // exe: 0x437D70..0x437D82 — with the canister still going under
    expect(poseOf(one)).toEqual(LENS)
    expect(one.engine.grenades.live()).toBe(1)
    one.until('the end of the sink', () => one.engine.grenades.live() === 0, 2)
    // exe: 0x4357FE..0x435816 — the canister is not the pig followed, so no marker
    // drops the mad one
    one.step(120)
    expect(offTheMark(one, one.others[1])).toBeLessThan(100)
  })

  test('nobody caught: the ride goes down with it, and mode 2 comes at the end of the sink', { tag: '@nodata' }, () => {
    const one = shotBattle({ shore: EVERYWHERE, others: [{ x: 14000, z: 14000 }] })
    letGo(one, MADNESS, UP)
    one.step()
    untilDoused(one)
    let steps = 0
    one.until('mode 2', () => {
      if (camera(one) === 'mode 2') return true
      expect(camera(one)).toBe(`ride ${MADNESS}`)
      steps++
      return false
    })
    // exe: 0x437D75, 0x4357F9..0x435886 — 25 frames after the splash
    expect(steps * STEP_SECONDS).toBeGreaterThanOrEqual(24 * FRAME_SECONDS)
    expect(steps * STEP_SECONDS).toBeLessThanOrEqual(26 * FRAME_SECONDS)
    expect(poseOf(one)).toEqual(LENS)
  })
})

test('R1 ground up to 7500 from the pig on the camera\'s side makes the view climb', { tag: '@nodata' }, () => {
  const ridge = (x: number, z: number): number => (Math.hypot(x, z) > 5000 && Math.hypot(x, z) < 6000 ? -4000 : 0)
  const game = new Game({ players: [{ name: 'A', pigNames: ['mad'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [mad] = game.players[0].pigs
  const view: BlastCamera = createBlastCamera({
    pigs: () => [mad],
    height: ridge,
    surface: ridge,
    aloft: () => false,
    lastMove: () => 0,
    motion: () => ({ vx: 0, vy: 0, vz: 0 }),
    walkingHome: () => false,
    inside: () => false,
    pressCut: () => null
  })
  const eye = { x: -3000, y: 1500, z: 0 }
  view.setLens({ camera: eye, ...bearingPitch(eye, { x: 0, y: 160, z: 0 }) })
  view.maddened(mad)
  view.update(2, { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK })
  const pose = view.pose()
  if (pose === null) throw new Error('mode 2 let go')
  // exe: weapons/madness-camera.md § The opening pass — row 2's 7500 (0x4D9534) with
  // `[cam+0x7A]` 0 (0x49ED5C); the suicide's 4000 stops short of this ridge
  expect(pose.camera.y).toBeGreaterThan(eye.y + 100)
})
