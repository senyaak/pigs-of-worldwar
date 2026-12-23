// PHASE 002 (domain) — CAMERA MODE 3 ON A PIG THAT IS NOT DYING: the survivor the
// ending's tour comes to, and the pig that reacts to the sergeant's remark at a
// turn's end (#1184).
//
// The sources are the disasm repo's `turns/end-of-game.md` (the
// tour), `turns/camera-give-back.md` (the remark) and `damage/dying-camera.md`
// § The cut (where it stands). A headless engine plays each battle on flat
// ground, and the real camera rig is asked where the picture is taken from. What
// is painted is e2e/002/tour-camera.spec.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import type { BattleView } from '../src/lib/game/platesUp'
import type { BattleSnapshot } from '../src/lib/game/snapshot'
import type { SceneCore } from '../src/renderer/src/three/battle/core'
import { watchVisited } from '../src/renderer/src/three/battle/passWatch'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain, terrainBlocks } from './fixture'

const FLAT = (): number => 0
const KEYFRAMES = 15

/** Ours one and theirs another, on flat ground, the first of ours to play and
 * the card of its turn cut; and the scene's camera on what the engine says. */
const field = (ours: number, theirs: number) => {
  const names = (side: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${side}${at}`)
  const spot = (x: number, z: number, heading: number) => ({ x, z, heading, body: NO_BODY, pigClass: 0, record: 0 })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: names('A', ours) },
      { name: 'THEIRS', pigNames: names('B', theirs) }
    ],
    spawns: [
      ...Array.from({ length: ours }, (_, at) => spot(at * 3000, 0, 0.7 + at)),
      ...Array.from({ length: theirs }, (_, at) => spot(at * 3000, 9000, 0))
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(FLAT),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 128 }, () => ({
        frameCount: KEYFRAMES,
        rotations: new Float32Array(KEYFRAMES * 15 * 3)
      })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(FLAT)
  })
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const state: { now: BattleSnapshot; lastView: BattleView } = { now: engine.snapshot(), lastView: 'chase' }
  const core = { chase: createChase(camera, terrain(FLAT)), state } as unknown as SceneCore
  /** The last picture: whether mode 3 took it. */
  let taken = false
  const step = (): void => {
    engine.update(STEP_SECONDS)
    state.now = engine.snapshot()
    taken = watchVisited(core, undefined, STEP_SECONDS)
  }
  const [A, B] = game.players
  return {
    engine,
    camera,
    state,
    taken: () => taken,
    step,
    seconds: (count: number): void => {
      for (let at = 0; at < Math.round(count / STEP_SECONDS); at++) step()
    },
    until: (what: string, done: () => boolean): void => {
      for (let at = 0; !done(); at++) {
        if (at * STEP_SECONDS > 40) throw new Error(`never came: ${what}`)
        step()
      }
    },
    ours: A.pigs,
    theirs: B.pigs,
    /** These pigs brought to nothing, and the turn's clock to its end. */
    fell: (...pigs: Pig[]): void => {
      for (const pig of pigs) {
        const amount = pig.health
        hurtPig(pig, amount, false, bus.emit)
        bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
      }
      while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
    }
  }
}

type Field = ReturnType<typeof field>

/** The picture is mode 3's cut on `pig`. */
const expectCut = (on: Field, pig: Pig): void => {
  expect(on.taken(), 'mode 3 has the camera').toBe(true)
  expect(on.state.now.visited?.pig).toBe(pig.id)
  const { position } = on.camera
  // exe: 0x4A1B4F..0x4A1B7F — 1000 (row 3 of 0x4D9528) out along its heading;
  // three's z is the game's negated. To the exe's whole numbers.
  expect(Math.abs(position.x - (pig.position.x + 1000 * Math.sin(pig.heading)))).toBeLessThan(2)
  expect(Math.abs(-position.z - (pig.position.z + 1000 * Math.cos(pig.heading)))).toBeLessThan(2)
  // exe: 0x4A1BA8..0x4A1BF2 — flat ground at 0 and 0x300 over it, higher than the
  // 300 over the body (0x4A1B97).
  expect(position.y).toBeCloseTo(768, 6)
  // exe: 0x4A1C11 — aimed at the body, so along the ground straight at the pig.
  const gaze = on.camera.getWorldDirection(new THREE.Vector3())
  const flat = Math.hypot(gaze.x, gaze.z)
  expect(gaze.x / flat).toBeCloseTo(-Math.sin(pig.heading), 2)
  expect(-gaze.z / flat).toBeCloseTo(-Math.cos(pig.heading), 2)
  expect(gaze.y).toBeLessThan(0)
  // exe: 0x4A1C8D — not settled on a living pig: cut again on every step, which
  // is what raises the plates (lib/game/platesUp.ts).
  expect(on.state.lastView).toBe('cut')
}

test('R1 each survivor the tour comes to is looked at from its front, for as long as it is there', { tag: '@nodata' }, () => {
  const on = field(3, 1)
  const [first, second, third] = on.ours
  on.fell(...on.theirs)
  on.until('the ending', () => on.state.now.ending !== null)
  // exe: 0x48FB43, 0x48FB51, 0x490EF3..0x490F06 — the last handover asks for mode
  // 4, and the tour first hands the camera on 0xC8 hundredths later.
  expect(on.state.now.ending?.watching).toBe(first.id)
  expect(on.taken()).toBe(false)
  on.seconds(1.8)
  expect(on.taken(), 'two seconds before the tour moves').toBe(false)
  for (const pig of [second, third]) {
    // exe: 0x490F70, 0x490F7F — the next survivor, and mode 3 with the snap.
    on.until(`${pig.name}`, () => on.state.now.ending?.watching === pig.id)
    expectCut(on, pig)
    // exe: 0x4A1C8D — there again on each step until the next one's two seconds.
    for (let at = 0; at < Math.round(1.8 / STEP_SECONDS); at++) {
      on.step()
      expectCut(on, pig)
    }
  }
})

test('R1 a lone survivor is cut to at the first two seconds when the pig the turn came to is dead', { tag: '@nodata' }, () => {
  const on = field(2, 1)
  const [able, baker] = on.ours
  on.fell(able, ...on.theirs)
  on.until('the ending', () => on.state.now.ending !== null)
  on.seconds(1.8)
  expect(on.taken(), 'two seconds before the tour moves').toBe(false)
  // exe: 0x48F9EF, 0x48FB43, 0x490F46..0x490F7F — the camera starts on the
  // side's cursor, ABLE, whom nothing asks whether it is alive; the first stamp
  // passes over it and hands on BAKER.
  on.seconds(0.4)
  // exe: 0x490F6B — and stays on it, the later stamps finding nobody else.
  for (let at = 0; at < Math.round(5 / STEP_SECONDS); at++) {
    on.step()
    expectCut(on, baker)
  }
})

test('R1 a lone survivor the turn came to is never handed on, so the turn’s own view stays', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  on.fell(...on.theirs)
  on.until('the ending', () => on.state.now.ending !== null)
  // exe: 0x490F69 — the tour passes over the pig the camera is on; and the last
  // handover took it out of mode 3 (0x48FB51), whichever pig the turn's end had
  // left it on.
  for (let at = 0; at < Math.round(5 / STEP_SECONDS); at++) {
    on.step()
    expect(on.taken()).toBe(false)
  }
})

test('R2 the acting pig is looked at from its front through the whole remark', { tag: '@nodata' }, () => {
  const on = field(2, 2)
  const [able] = on.ours
  on.fell(on.theirs[0])
  on.until('the remark', () => on.state.now.sergeant)
  // exe: 0x497917, 0x497926 — `SetSubject` of the pig that reacts, `SetMode(3, 1)`.
  expectCut(on, able)
  on.engine.battle.setSargeSpeaking(true)
  for (let at = 0; at < Math.round(3 / STEP_SECONDS); at++) {
    on.step()
    expectCut(on, able)
  }
  on.engine.battle.setSargeSpeaking(false)
  on.until('the next turn', () => !on.state.now.sergeant)
  expect(on.taken(), 'the next turn is in mode 4 (0x48FB51)').toBe(false)
})

test('R2 with the acting pig dead it is the first of its side left', { tag: '@nodata' }, () => {
  // One lost and behind on health, so he commiserates (0x498439).
  const on = field(3, 4)
  const [able, baker] = on.ours
  on.fell(able)
  on.until('the remark', () => on.state.now.sergeant)
  // exe: 0x4978DC..0x4978EF, 0x4992D0 — the acting pig is gone (state 8).
  expectCut(on, baker)
})

test('R2 with nobody left to react the camera stays where it stands', { tag: '@nodata' }, () => {
  const on = field(1, 2)
  on.fell(on.ours[0])
  let stood = on.camera.position.clone()
  let turned = on.camera.quaternion.clone()
  on.until('the remark', () => {
    if (on.state.now.sergeant) return true
    stood = on.camera.position.clone()
    turned = on.camera.quaternion.clone()
    return false
  })
  expect(on.state.now.visited).toBeNull()
  on.engine.battle.setSargeSpeaking(true)
  for (let at = 0; at < Math.round(2 / STEP_SECONDS); at++) {
    // A pause's flight over the map moves the screen's camera and not the rig
    // (three/battle/survey.ts); the view comes back to where it stood
    // (exe: turns/camera-give-back.md, a camera with no subject).
    if (at === 20) {
      on.camera.position.set(9000, 9000, 9000)
      on.camera.quaternion.set(0, 0, 0, 1)
    }
    on.step()
    // exe: 0x4A19EE — no subject: the handler leaves before it writes anything,
    // the plates' flag included.
    expect(on.taken()).toBe(true)
    expect(on.camera.position.distanceTo(stood), `step ${at}`).toBeLessThan(1e-6)
    expect(on.camera.quaternion.angleTo(turned), `step ${at}`).toBeLessThan(1e-6)
    expect(on.state.lastView).toBe('rest')
  }
})
