// PHASE 002 (domain) — A PAUSE WHILE THE CAMERA IS ON A TNT THE CLOCK RAN OUT
// OVER (#779): the view comes back cut to a place of its own off the charge, and
// stands there until the charge is over.
//
// The sources are the disasm repo's `frontend/pause-camera.md` — mode 7 keeps the
// subject it found (0x49FB08) and the close gives it back (0x49F86C), so the snap
// of mode 0x10 is off the charge — and `turns/run-out-camera.md` for the view it
// interrupts. A headless engine plays each turn. The same pause on a pig in its
// press window is unit/pressPause.spec.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { TargetPose } from '../src/lib/game/homingAim'
import type { Point } from '../src/lib/game/pose'
import type { PressCut } from '../src/lib/game/pressCamera'
import { SKILL } from '../src/lib/game/skills'
import type { BattleSnapshot } from '../src/lib/game/snapshot'
import { fromExeY } from '../src/lib/game/terrain'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { watchCharge } from '../src/renderer/src/three/battle/chargeWatch'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain, terrainBlocks } from './fixture'

const FLAT = (): number => 0
/** The clip a charge is laid in, exe frames
 * (exe: weapons/fire/press-camera.md § How long it lasts). */
const LAYING = { clip: 77, frames: 28 }
/** Half the height of TNT's box (exe: 0x437FC0): what its middle lies over the
 * ground. */
const HALF = fromExeY(64)

/** Where the screen's camera is told to stand: somewhere over the map, which the
 * view after a pause has nothing to do with. */
const MAP: TargetPose = { camera: { x: -9000, y: 7000, z: -4000 }, yaw: 800, pitch: 3500 }

/** A pig facing 0.7 with a TNT in hand, and the other side's far ahead of it. */
const scene = () => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0.7 },
      { x: 6000, z: 6000, heading: 0 }
    ],
    turnSeconds: 60
  })
  const [pig] = game.players.flatMap((player) => player.pigs)
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(FLAT),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, (_, clip) => ({
        frameCount: clip === LAYING.clip ? LAYING.frames : 28,
        rotations: new Float32Array()
      })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(FLAT),
    computer: () => false
  })
  const { battle } = engine
  const now = (): BattleSnapshot => engine.snapshot()
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k * STEP_SECONDS > 40) throw new Error(`never came: ${what}`)
      step()
    }
  }
  step()
  game.cutTurnStart()
  pig.carrying.push({ skill: SKILL.TNT, amount: 2 })
  pig.holding = SKILL.TNT
  step()
  until('the TNT in hand', () => battle.view().mayAct)
  const pause = (): void => {
    battle.pauseOpened()
    battle.pauseClosed()
  }
  return {
    game,
    pig,
    battle,
    now,
    step,
    until,
    pause,
    /** The TNT pressed, and paused in its press window or not. */
    lay: (paused = false): void => {
      battle.setFiring(true, true)
      step()
      battle.setFiring(false, false)
      step(5)
      expect(now().pressing).toBe(true)
      if (paused) pause()
      until('the charge laid and the pig handed back', () => now().lobs.length === 1 && !now().pressing)
    },
    /** A burst beside the charge, which throws it and sets nothing off. */
    shove: (): void => {
      const [{ x, y, z }] = now().lobs
      battle.announce({ kind: 'blasted', at: { x: x - 512, y, z }, effect: 0x43, radius: 0x800, force: 0x5dc })
    },
    /** …and the turn's time run out over it. */
    runOut: (): void => {
      game.hurryTurn(0.1)
      until('the camera on the charge', () => now().charge !== null)
    }
  }
}

type Scene = ReturnType<typeof scene>

const cutOf = (one: Scene): PressCut => {
  const { chargeCut } = one.now()
  if (chargeCut === null) throw new Error('the pause cut no view of the charge')
  return chargeCut
}

test('WHEN a pause ends over the charge THEN the view is cut 1500 out by the charge\'s own turn, and 768 up', { tag: '@nodata' }, () => {
  const one = scene()
  one.lay()
  one.runOut()
  expect(one.now().chargeCut, 'gliding until the pause').toBeNull()
  // Where the pig stands and faces has no part in it.
  one.pig.heading = -2
  one.pig.position.x -= 400
  one.pause()
  const [charge] = one.now().lobs
  const { eye, look } = cutOf(one)
  // exe: 0x4A3735..0x4A3765, 0x437FBD — along the charge's yaw, none since it
  // landed, plus 0x600 of 4096: the exe's (cos 135°, sin 135°) of 0x44E620, by
  // row 16's 1500 (0x4A3780).
  expect(eye.x - charge.x).toBeCloseTo(-1500 * Math.SQRT1_2, 6)
  expect(eye.z - charge.z).toBeCloseTo(1500 * Math.SQRT1_2, 6)
  // exe: 0x4A37F8..0x4A3801 — flat ground at 0 plus 0x300, higher than 300 over
  // the middle of a charge lying on it (0x4A37A0).
  expect(eye.y).toBeCloseTo(768, 6)
  // exe: 0x4A3820 — aimed at its middle.
  expect(look).toEqual({ x: charge.x, y: HALF, z: charge.z })
})

test('THEN the camera stands there, looking where it looked, until the charge is over', { tag: '@nodata' }, () => {
  const one = scene()
  one.lay()
  one.runOut()
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const state = { now: one.now(), lastView: 'press' }
  const core = {
    chase: createChase(camera, terrain(FLAT)),
    tween: { at: (_key: unknown, at: Point) => at },
    engine: { alpha: () => 1 },
    state
  } as unknown as SceneCore
  one.pause()
  const { eye, look } = cutOf(one)
  const gaze = new THREE.Vector3(look.x - eye.x, look.y - eye.y, eye.z - look.z).normalize()
  // exe: 0x4A36C5 — settled, the handler returns before it reads the subject at
  // all: a charge thrown about is not followed.
  one.shove()
  let steps = 0
  let strayed = 0
  one.until('the charge gone off', () => {
    state.now = one.now()
    if (state.now.charge === null) return true
    strayed = Math.max(strayed, Math.abs(state.now.charge.at.x - look.x))
    expect(watchCharge(core, undefined, FRAME_SECONDS)).toBe(true)
    // Three's axes: z the game's negated.
    expect(camera.position.toArray(), `step ${steps}`).toEqual([eye.x, eye.y, -eye.z])
    // exe: 0x4A383A — straight at it, none of the look above left.
    expect(camera.getWorldDirection(new THREE.Vector3()).distanceTo(gaze), `step ${steps}`).toBeLessThan(1e-6)
    // The handler never reaches the tail that writes the plates' flag, as on a
    // pig (lib/game/platesUp.ts).
    expect(state.lastView).toBe('pressCut')
    steps++
    return false
  })
  // exe: turns/run-out-camera.md § The TNT's four seconds — the rest of the
  // fuse, about 55 to 62 of the exe's frames.
  expect((steps * STEP_SECONDS) / FRAME_SECONDS).toBeGreaterThan(50)
  expect(strayed, 'the charge was thrown').toBeGreaterThan(100)
})

test('a second pause cuts again, off the charge where it is by then', { tag: '@nodata' }, () => {
  const one = scene()
  one.lay()
  one.runOut()
  one.pause()
  const first = cutOf(one)
  one.shove()
  one.step(20)
  expect(cutOf(one)).toEqual(first)
  one.pause()
  // exe: 0x492038, 0x49F798 — the press view asked for again, unsettled.
  const [charge] = one.now().lobs
  expect(charge.x - first.look.x, 'it was thrown').toBeGreaterThan(50)
  expect(cutOf(one).look.x).toBeCloseTo(charge.x, 6)
  expect(cutOf(one).eye.x - charge.x).toBeCloseTo(-1500 * Math.SQRT1_2, 6)
})

test('WHEN the charge goes off THEN mode 2 opens from the cut, not from the map', { tag: '@nodata' }, () => {
  for (const lens of [MAP, null]) {
    const one = scene()
    one.lay()
    if (lens !== null) one.battle.setLens(lens)
    one.runOut()
    one.pause()
    const { eye, look } = cutOf(one)
    one.until('the blast has the camera', () => one.now().blast !== null)
    const { blast } = one.now()
    if (blast === null) throw new Error('mode 2 did not open')
    // exe: 0x4357F9..0x435886 — `SetMode(2, 0)` moves nothing: the camera is
    // where mode 0x10 left it, and the marker is dropped, so it holds there.
    expect(Math.hypot(blast.camera.x - eye.x, blast.camera.y - eye.y, blast.camera.z - eye.z)).toBeLessThan(2)
    // …still turned on the charge's place (0x4A383A), 4096ths.
    const yaw = (Math.atan2(look.z - eye.z, look.x - eye.x) * 4096) / (2 * Math.PI)
    expect(Math.abs((((blast.yaw - yaw) % 4096) + 4096 + 2048) % 4096 - 2048)).toBeLessThan(2)
    expect(one.now().charge).toBeNull()
    expect(one.now().chargeCut).toBeNull()
  }
})

test('the pig\'s cut in the press window and the charge\'s after the clock are not each other\'s', { tag: '@nodata' }, () => {
  const one = scene()
  one.lay(true)
  const { pressCut } = one.now()
  expect(pressCut).not.toBeNull()
  one.runOut()
  // exe: 0x49EC81, 0x49009D — a new subject and a request without the snap: the
  // view of the charge glides, whatever a pause did to the pig's.
  expect(one.now().chargeCut).toBeNull()
  one.battle.setLens(MAP)
  one.pause()
  expect(one.now().pressCut, 'the pig\'s is left as it was').toEqual(pressCut)
  expect(cutOf(one)).not.toEqual(pressCut)
  // …and with no pause over the charge, its end is watched from where the view
  // of it stood, never from the pig's cut.
  const plain = scene()
  plain.lay(true)
  plain.runOut()
  plain.battle.setLens(MAP)
  plain.until('the blast has the camera', () => plain.now().blast !== null)
  expect(plain.now().blast?.camera).toEqual(MAP.camera)
})

test('nothing of it is left to the next turn', { tag: '@nodata' }, () => {
  const one = scene()
  one.lay()
  one.runOut()
  one.pause()
  expect(one.now().chargeCut).not.toBeNull()
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.now().chargeCut).toBeNull()
  expect(one.now().blast).toBeNull()
  // A pause there cuts nothing: no charge and no press view is up.
  one.pause()
  expect(one.now().chargeCut).toBeNull()
  expect(one.now().pressCut).toBeNull()
})
