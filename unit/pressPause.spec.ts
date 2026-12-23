// PHASE 002 (domain) — A PAUSE IN THE PRESS WINDOW (#779): the camera flies over
// the map while the menu is up, and comes back cut to a place of the press
// view's own, where it stands dead still until something else takes it.
//
// Every number is the disasm repo's `frontend/pause-camera.md` and
// `weapons/fire/press-camera.md` § The snap. The standing still is a defect of
// the exe, built as the exe has it (docs/facts/exe-fixes.md). Through the whole
// headless engine, and the rig (three/chase.ts) driven headless; the pause key
// and the menu in front of it are e2e/002/press-pause.spec.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { ORBIT_RADIUS } from '../src/lib/game/mapView'
import { pressCut } from '../src/lib/game/pressCamera'
import type { GroundAt, PressCut, Spot } from '../src/lib/game/pressCamera'
import { SKILL } from '../src/lib/game/skills'
import { createChase } from '../src/renderer/src/three/chase'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { survey } from '../src/renderer/src/three/battle/survey'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain, terrainBlocks } from './fixture'

/** The first medic step, whose kit holds 52, and the grunt it faces. */
const ORDERLY = 11
const GRUNT = 0
const DEG = Math.PI / 180
const FLAT = (): number => 0
const flatGround: GroundAt = () => 0

/** An orderly at the origin facing +z, its turn running, `skill` in hand and
 * drawn. */
const rig = (skill: Pig['holding']) => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['medic'] },
      { name: 'B', pigNames: ['grunt'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: ORDERLY },
      { x: 0, z: -3000, heading: 0, pigClass: GRUNT }
    ]
  })
  game.cutTurnStart()
  const [medic, other] = game.players.flatMap((player) => player.pigs)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(FLAT),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 74, rotations: new Float32Array() })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(FLAT)
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k * STEP_SECONDS > 20) throw new Error(`never came: ${what}`)
      step()
    }
  }
  medic.carrying.push({ skill: SKILL.SUICIDE, amount: 1 }, { skill: SKILL.SHOCKWAVE, amount: 1 })
  medic.holding = skill
  until('the pig may act', () => engine.battle.view().mayAct)
  return {
    game,
    medic,
    other,
    engine,
    heard,
    step,
    until,
    press: (): void => {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(false, false)
    },
    pause: (): void => {
      engine.battle.pauseOpened()
      engine.battle.pauseClosed()
    }
  }
}

const cutOf = (one: ReturnType<typeof rig>): PressCut => {
  const { pressCut: cut } = one.engine.snapshot()
  if (cut === null) throw new Error('the pause cut no press view')
  return cut
}

/** Out from the pig on the flat, up from flat ground, and degrees round from the
 * way it faces, positive to its right (a remake heading grows that way,
 * lib/game/pressCamera.ts). */
const place = (eye: Spot, pig: Pig): { flat: number; up: number; round: number } => {
  const bearing = Math.atan2(eye.x - pig.position.x, eye.z - pig.position.z) - pig.heading
  return {
    flat: Math.hypot(eye.x - pig.position.x, eye.z - pig.position.z),
    up: eye.y,
    round: (((bearing / DEG + 180) % 360) + 360) % 360 - 180
  }
}

test('R1 WHEN the pause is up in the press window THEN the camera flies mode 7 over the map', { tag: '@nodata' }, () => {
  const one = rig(SKILL.HEALING_HANDS)
  one.press()
  one.step(5)
  expect(one.engine.snapshot().pressing, 'the press view is up').toBe(true)
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const state = {
    now: one.engine.snapshot(),
    flying: false,
    bearing: 0,
    dwell: 0,
    watching: 0,
    flightAt: new THREE.Vector3(),
    lookingAt: new THREE.Vector3(),
    worldPoint: new THREE.Vector3(),
    lastView: 'press'
  }
  const core = { host: { camera }, query: terrain(FLAT), root: new THREE.Object3D(), state } as unknown as SceneCore
  const seen = Array.from({ length: 50 }, () => {
    survey(core, FRAME_SECONDS)
    return camera.position.clone()
  })
  // exe: 0x49205F — the pause asks for mode 7 whatever mode has the camera, the
  // press view's 0x10 among them (frontend/pause-camera.md)…
  expect(state.lastView).toBe('map')
  // …the figure-eight 11000 out along its long axis (scanner/map-view.md)…
  expect(ORBIT_RADIUS).toBe(11000)
  expect(Math.hypot(seen[0].x, seen[0].z)).toBeGreaterThan(10000)
  // …the bearing six of 4096 on every frame (0x4A4E5E).
  for (let at = 1; at < seen.length; at++) expect(seen[at].distanceTo(seen[at - 1]), `frame ${at}`).toBeGreaterThan(1)
})

test('R2 WHEN the pause ends THEN the camera is cut 1500 out, 768 up and 135° round to the pig\'s left', { tag: '@nodata' }, () => {
  for (const heading of [0, 1.1, -2.5]) {
    const one = rig(SKILL.HEALING_HANDS)
    one.medic.heading = heading
    one.press()
    one.step(5)
    expect(one.engine.snapshot().pressCut, 'gliding until the pause').toBeNull()
    one.pause()
    const at = place(cutOf(one).eye, one.medic)
    // exe: 0x4A3762..0x4A378F — row 16's 1500 (0x4D9588) along the heading plus
    // 0x600; to the left, library/handedness.md.
    expect(at.flat).toBeCloseTo(1500, 6)
    expect(at.round).toBeCloseTo(-135, 6)
    // exe: 0x4A37F8..0x4A3801 — the ground under it plus 0x300.
    expect(at.up).toBeCloseTo(768, 6)
    // Aimed at the middle of the pig, 160 over its feet (0x479860).
    expect(cutOf(one).look.y).toBeCloseTo(-one.medic.position.y + 160, 6)
  }
})

test('R2 the cut is 300 over a body high above the ground, and asks no ground past ±15000', { tag: '@nodata' }, () => {
  // exe: 0x4A37B7..0x4A3801.
  expect(pressCut({ x: 0, y: 2000, z: 0 }, 0, flatGround).eye.y).toBe(2300)
  const high: GroundAt = () => 5000
  expect(pressCut({ x: 0, y: 160, z: 0 }, 0, high).eye.y).toBe(5768)
  expect(pressCut({ x: -14900, y: 160, z: 0 }, 0, high).eye.y).toBe(460)
})

test('R2 AND it does not move again until the view lets go, whatever the pig does', { tag: '@nodata' }, () => {
  const one = rig(SKILL.HEALING_HANDS)
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(FLAT))
  one.press()
  one.step(5)
  // Gliding somewhere else entirely before the pause.
  chase.press({ x: 0, y: 0, z: 0 }, 0, false, null)
  const glided = camera.position.clone()
  one.pause()
  const { eye, look } = cutOf(one)
  chase.stand(cutOf(one), FRAME_SECONDS)
  // Three's axes: z the game's negated.
  expect(camera.position.toArray()).toEqual([eye.x, eye.y, -eye.z])
  expect(camera.position.distanceTo(glided), 'a cut away from the glide').toBeGreaterThan(300)
  const gaze = camera.getWorldDirection(new THREE.Vector3())
  const straight = new THREE.Vector3(look.x - eye.x, look.y - eye.y, eye.z - look.z).normalize()
  // exe: 0x4A3801..0x4A3894 — straight at the body: the look above it is the
  // common tail's, and the cut never reaches it.
  expect(gaze.distanceTo(straight)).toBeLessThan(1e-6)
  let steps = 0
  one.until('the view lets go', () => {
    const now = one.engine.snapshot()
    if (!now.pressing) return true
    // Turned and pushed about: exe 0x4A36C5, settled, the handler returns before
    // it reads the pig at all.
    one.medic.heading += 0.05
    one.medic.position.x += 3
    chase.stand(cutOf(one), FRAME_SECONDS)
    expect(camera.position.toArray(), `step ${steps}`).toEqual([eye.x, eye.y, -eye.z])
    expect(camera.getWorldDirection(new THREE.Vector3()).distanceTo(gaze), `step ${steps}`).toBeLessThan(1e-9)
    steps++
    return false
  })
  expect(steps, 'it stood for most of the ten-frame fuse and the 74-frame clip').toBeGreaterThan(60)
})

test('R2 a second pause cuts it again from the pig as it then is, and the next press glides', { tag: '@nodata' }, () => {
  const one = rig(SKILL.HEALING_HANDS)
  one.press()
  one.step(5)
  one.pause()
  const first = cutOf(one)
  one.medic.heading = 1
  one.step(5)
  expect(cutOf(one)).toEqual(first)
  // exe: 0x492038 remembers 0x10 again, and the close clears the settled flag
  // (0x49F798): the cut is made from the heading the pig has now.
  one.pause()
  expect(cutOf(one)).not.toEqual(first)
  expect(place(cutOf(one).eye, one.medic).round).toBeCloseTo(-135, 6)
  one.until('the view lets go', () => !one.engine.snapshot().pressing)
  one.until('it may act again', () => one.engine.battle.view().mayAct)
  one.press()
  // exe: 0x469518 — `Pig::Fire` asks with a second argument of 0.
  expect(one.engine.snapshot().pressing).toBe(true)
  expect(one.engine.snapshot().pressCut).toBeNull()
})

test('a pause with no press view up cuts none', { tag: '@nodata' }, () => {
  const one = rig(SKILL.HEALING_HANDS)
  one.pause()
  expect(one.engine.snapshot().pressCut).toBeNull()
  one.press()
  expect(one.engine.snapshot().pressCut).toBeNull()
})

for (const [name, skill] of [
  ['51 SUICIDE', SKILL.SUICIDE],
  ['56 SHOCKWAVE', SKILL.SHOCKWAVE]
] as const) {
  test(`R2 WHEN ${name} goes off after a pause THEN mode 2 opens where the view stood`, { tag: '@nodata' }, () => {
    const one = rig(skill)
    one.press()
    one.step(5)
    one.pause()
    const { eye } = cutOf(one)
    one.until('the blast has the camera', () => one.engine.snapshot().blast !== null)
    const { blast } = one.engine.snapshot()
    if (blast === null) throw new Error('mode 2 did not open')
    // exe: weapons/fire/follow-camera.md — `SetMode(2, 0)` moves nothing: the
    // camera is where mode 0x10 left it (0x47CC67, 0x47CD26).
    expect(Math.hypot(blast.camera.x - eye.x, blast.camera.y - eye.y, blast.camera.z - eye.z)).toBeLessThan(5)
  })
}

test('a pause is the camera\'s alone: the battle runs on as if there had been none', { tag: '@nodata' }, () => {
  const run = (paused: boolean): { events: string; state: string } => {
    const one = rig(SKILL.SHOCKWAVE)
    // In the shockwave's reach, so the blast rolls and throws.
    one.other.position.x = 300
    one.other.position.z = 300
    one.press()
    one.step(5)
    if (paused) one.pause()
    one.step(400)
    const { pigs, clock, player } = one.engine.snapshot()
    return { events: JSON.stringify(one.heard), state: JSON.stringify({ pigs, clock, player }) }
  }
  expect(run(true)).toEqual(run(false))
})
