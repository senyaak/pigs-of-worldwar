// PHASE 002 — WHOM THE CAMERA HAS AS THE PREGAME CARD CLOSES (#1825): a cut to
// the opening pig, the glide onto one under its canopy, or no pig at all. A
// headless engine runs the card and the scene's camera is asked where it stands.
// three/battle/openingView.ts and three/battle/survey.ts; the picture itself is
// e2e/001/pregame-camera.spec.ts.
//
// The source is the disasm repo's `turns/pregame-card.md` § PLAY THIS LEVEL and
// § The camera with no pig.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { PigSpawn } from '../src/lib/game/game'
import { DropLift } from '../src/lib/game/parachute'
import { EMPTY_WORD } from '../src/lib/game/pregameCard'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { closeCard, openingAfterPause, watchOpening } from '../src/renderer/src/three/battle/openingView'
import { createSceneState } from '../src/renderer/src/three/battle/state'
import { survey } from '../src/renderer/src/three/battle/survey'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain, terrainBlocks } from './fixture'

const FLAT = (): number => 0

/** Two sides of one pig on flat ground under the card, pig 0 to act, and the
 * scene's camera flying over them. The flight looks at pig `looked` first: at 0
 * as the list has it, at 1 with pig 0 stood where the path begins. */
const field = (looked: 0 | 1, drops: readonly [boolean, boolean] = [false, false], lift = DropLift.Built) => {
  const at = (x: number, falls: boolean): PigSpawn => ({ x, z: looked === 1 && x > 0 ? 500 : 6000, heading: 0, ...(falls ? { drop: lift } : {}) })
  const players = [
    { name: 'A', pigNames: ['a'] },
    { name: 'B', pigNames: ['b'] }
  ]
  const game = new Game({ players, spawns: [at(looked === 0 ? -9000 : 9000, drops[0]), at(-3000, drops[1])] }, 2)
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(FLAT),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'GENMUD',
      parachutes: drops.includes(true)
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(FLAT),
    pregame: true
  })
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const query = terrain(FLAT)
  const state = createSceneState(engine)
  const core = { host: { camera }, query, chase: createChase(camera, query), engine, state } as unknown as SceneCore
  const [A, B] = game.players
  return {
    state,
    pigs: [A.pigs[0], B.pigs[0]],
    /** The camera in the exe's frame, height up. */
    eye: () => ({ x: camera.position.x, y: camera.position.y, z: -camera.position.z }),
    gaze: () => {
      const along = camera.getWorldDirection(new THREE.Vector3())
      return { x: along.x, y: along.y, z: -along.z }
    },
    /** This many pictures of the flight, `delta` seconds each: one of the exe's frames. */
    fly(pictures: number, delta = FRAME_SECONDS): void {
      for (let at = 0; at < pictures; at++) {
        engine.update(delta)
        state.now = engine.snapshot()
        survey(core, delta)
      }
    },
    /** PLAY THIS LEVEL, and whether the opening has its picture. */
    play(): boolean {
      const card = state.now
      engine.battle.pregamePass({ acting: { ...EMPTY_WORD, freshFire: true }, waiting: EMPTY_WORD })
      state.now = engine.snapshot()
      closeCard(core, card)
      return watchOpening(core, undefined, FRAME_SECONDS)
    },
    /** One more picture of the battle. */
    step(): boolean {
      engine.update(FRAME_SECONDS)
      state.now = engine.snapshot()
      return watchOpening(core, undefined, FRAME_SECONDS)
    },
    resume: () => openingAfterPause(core)
  }
}

type Field = ReturnType<typeof field>

/** The picture with no pig: the map's middle, height 0, level, along +x. */
const expectStill = ({ eye, gaze, state }: Field): void => {
  // exe: 0x49EB64..0x49EBC2 — where the build left the camera.
  expect(eye().x).toBeCloseTo(0, 6)
  expect(eye().y).toBeCloseTo(0, 6)
  expect(eye().z).toBeCloseTo(0, 6)
  expect(gaze().x).toBeCloseTo(1, 6)
  expect(gaze().y).toBeCloseTo(0, 6)
  expect(state.lastView).toBe('rest')
}

test('the flight on another pig: the close is the cut behind the opening one', { tag: '@nodata' }, () => {
  const on = field(1)
  on.fly(20)
  expect(on.state.flight?.now.watching).toBe(on.pigs[1].id)
  // exe: 0x4969E8..0x496A07 — the subject is new, so the ordinary view has it.
  expect(on.play()).toBe(false)
  expect(on.state.opening).toBeNull()
})

test('the flight on the opening pig: no pig, one picture from the map\'s middle, then the turn', { tag: '@nodata' }, () => {
  const on = field(0)
  on.fly(20)
  // exe: 0x49EC4E, 0x49F86C — the same subject is no change, and leaving the
  // flight puts back none.
  expect(on.play()).toBe(true)
  expectStill(on)
  // exe: 0x490CDB..0x490D5A — START OF GAME left in the next pass.
  expect(on.step()).toBe(false)
  expect(on.state.opening).toBeNull()
})

test('it goes by whom the flight is on at the press, not whom it began with', { tag: '@nodata' }, () => {
  const on = field(0)
  // exe: 0x4A4F37 — the first pig is looked at for 127 calls.
  on.fly(130)
  expect(on.state.flight?.now.watching).toBe(on.pigs[1].id)
  expect(on.play()).toBe(false)
})

test('with the opening pig on its canopy and looked at, the still picture stands for the whole drop', { tag: '@nodata' }, () => {
  const on = field(0, [true, true])
  on.fly(5)
  expect(on.play()).toBe(true)
  let pictures = 1
  while (on.step()) {
    // exe: 0x490C2F..0x490C83 — nothing gives the camera a pig before that.
    expectStill(on)
    pictures++
    if (pictures > 1000) throw new Error('the drop never ended')
  }
  expect(on.state.now.pigs.some((pig) => pig.underCanopy)).toBe(false)
  expect(pictures).toBeGreaterThan(50)
})

test('a FIRE ahead of the first step on a generated level: its canopies are up, though none is drawn, and it glides the same', { tag: '@nodata' }, () => {
  const on = field(1, [true, true], DropLift.Placed)
  // A picture with no step of the battle in it: nobody has landed.
  on.fly(1, STEP_SECONDS / 4)
  // exe: parachute/generated-drop.md § What it holds up — 0x49695C..0x4969CD finds
  // the canopy by the pig's own flag, seen or not.
  expect(on.play()).toBe(true)
  expect(on.state.opening?.glide?.pig).toBe(on.pigs[0].id)
  expect(on.state.lastView).toBe('face')
})

test('with canopies up and another pig looked at, it glides from the map\'s middle to the front of the opening pig', { tag: '@nodata' }, () => {
  const on = field(1, [true, true])
  on.fly(5)
  const [pig] = on.pigs
  expect(on.play()).toBe(true)
  expect(on.state.lastView).toBe('face')
  // exe: 0x4A4D5E, the flight holds the look above its pig at none, so the glide
  // has no tilt from its first step.
  expect(on.state.opening?.glide?.steps.now.tilt).toBe(0)
  // exe: 0x49F7BC..0x49F86F — out of (0, 0, 0), two steps on: less than a third
  // of the way to a place 1000 and a little in front of a pig 9000 out.
  const first = on.eye()
  expect(Math.hypot(first.x, first.z)).toBeLessThan(3500)
  const bearing = (): number => {
    const { x, z } = on.eye()
    return Math.atan2(x - pig.position.x, z - pig.position.z)
  }
  let last = first
  for (let pictures = 0; pictures < 60; pictures++) {
    expect(on.step()).toBe(true)
    const now = on.eye()
    // A glide: no picture jumps from the one before.
    expect(Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z)).toBeLessThan(1600)
    last = now
  }
  // exe: 0x4A1C99..0x4A1E5E — in front of the pig, on its own heading.
  expect(Math.abs(bearing() - pig.heading)).toBeLessThan(0.05)
  // …looking back at it.
  expect(on.gaze().z).toBeLessThan(0)
})

test('the canopy is another pig\'s: it is that pig the camera is handed', { tag: '@nodata' }, () => {
  const seen = field(1, [false, true])
  seen.fly(5)
  // exe: 0x49696F..0x4969A0 — the first of the list under one, when the acting
  // pig is not; the flight is on that very pig.
  expect(seen.play()).toBe(true)
  expectStill(seen)

  const other = field(0, [false, true])
  other.fly(5)
  expect(other.play()).toBe(true)
  expect(other.state.opening?.glide?.pig).toBe(other.pigs[1].id)
})

test('a pause over the glide ends in a cut in front of the pig; over the still picture it changes nothing', { tag: '@nodata' }, () => {
  const on = field(1, [true, true])
  on.fly(5)
  on.play()
  on.resume()
  expect(on.step()).toBe(true)
  // exe: 0x491F61, 0x49219E.
  expect(on.state.lastView).toBe('cut')
  const { x, z } = on.eye()
  const { position } = on.pigs[0]
  expect(Math.abs(x - position.x)).toBeLessThan(2)
  expect(z - position.z).toBeGreaterThanOrEqual(1000)

  const none = field(0, [true, true])
  none.fly(5)
  none.play()
  none.resume()
  expect(none.step()).toBe(true)
  expectStill(none)
})
