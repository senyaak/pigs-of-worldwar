// PHASE 002 (domain) — THE CROSSES of the targeting view (#1381): which pig has one, by
// whose clock the pig on turn's blinks, its colour and its place (lib/game/targetCross.ts),
// what the engine tells of them, and how a view lays them (three/targetCrossArt.ts).
//
// The source for every claim is `weapons/targeting.md` § The flag over each pig, in the
// disasm repo. No Electron: nothing is drawn here; e2e/002/target-crosses.spec.ts reads
// the canvas.

import { expect, test } from '@playwright/test'

import * as THREE from 'three'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { DisplayMode } from '../src/lib/game/launchSettings'
import type { PigShot } from '../src/lib/game/snapshot'
import { CROSS_DEPTH, CROSS_SIDE, crossAt, crossBlinksUp, crossColour, hasCross } from '../src/lib/game/targetCross'
import type { CrossPig } from '../src/lib/game/targetCross'
import { FLAKES } from '../src/renderer/src/three/weatherField'
import { flakeOrder, squareOrder } from '../src/renderer/src/three/addedOrder'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { createTargetCrossArt } from '../src/renderer/src/three/targetCrossArt'
import type { TargetCross } from '../src/renderer/src/three/targetCrossArt'
import { terrain, terrainBlocks } from './fixture'

test('R1, R2: the colour is the row of the pig\'s skin, and Team Lard\'s is read past the last', { tag: '@nodata' }, () => {
  // exe: 0x4C2E78, by 0x440BD8..0x440C01. By NATION here: American is skin 2 and French 1,
  // German 4, Russian 5 and Japanese 3 (0x4508F6..0x450914).
  expect([0, 1, 2, 3, 4, 5].map(crossColour)).toEqual([
    [0, 128, 0],
    [0, 0, 255],
    [96, 255, 255],
    [255, 0, 0],
    [255, 255, 0],
    [128, 128, 128]
  ])
  // exe: 0x4C2E9C..0x4C2EA0 — the words after the six rows, their low bytes.
  expect(crossColour(6)).toEqual([0, 39, 211])
})

test('R1: the blink is 0.64 s up and 0.64 s down, up first', { tag: '@nodata' }, () => {
  // exe: 0x440B40 — bit 0x40 of a clock in hundredths.
  const ups = Array.from({ length: 256 }, (_, clock) => crossBlinksUp(clock))
  expect(ups.map(Number).join('')).toBe(`${'1'.repeat(64)}${'0'.repeat(64)}`.repeat(2))
})

const SOLDIER = 0
const HIDERS = [8, 9, 10]
const SEAT = { x: 1, y: 2, z: 3 }
const has = (shot: Partial<PigShot>, pig: Partial<CrossPig>, turnClock = 0): boolean =>
  hasCross(
    { sheltered: false, hidden: false, aboard: false, seat: null, dead: false, ...shot } as PigShot,
    { pigClass: SOLDIER, onTurn: false, ownTurn: false, ...pig },
    turnClock
  )

test('point 6: who has a cross', { tag: '@nodata' }, () => {
  const down = 64
  // exe: 0x440B3B, 0x440B40 — the pig on turn blinks, whatever its class.
  for (const pigClass of [SOLDIER, ...HIDERS]) {
    expect(has({}, { pigClass, onTurn: true, ownTurn: true })).toBe(true)
    expect(has({}, { pigClass, onTurn: true, ownTurn: true }, down)).toBe(false)
  }
  for (const clock of [0, down]) {
    // exe: 0x440B7E..0x440B96 — another side's scout, sniper and spy have none, the side on
    // turn's own a steady one, and so has everybody else.
    for (const pigClass of HIDERS) {
      expect(has({}, { pigClass }, clock)).toBe(false)
      expect(has({}, { pigClass, ownTurn: true }, clock)).toBe(true)
    }
    for (const pigClass of [0, 1, 2, 3, 4, 5, 6, 7, 11]) expect(has({}, { pigClass }, clock), `class ${pigClass}`).toBe(true)
  }
  // exe: 0x44E43E..0x44E4F7 — its drawn byte down, it has none…
  for (const gone of ['hidden', 'aboard', 'sheltered'] as const) expect(has({ [gone]: true }, {})).toBe(false)
  // …but the one inside a mount has, and one dead on the field too (0x440A4D).
  expect(has({ sheltered: true, seat: SEAT }, {})).toBe(true)
  expect(has({ dead: true }, {})).toBe(true)
})

test('point 4: a cross is at the feet, on whole units', { tag: '@nodata' }, () => {
  // exe: 0x440AAA..0x440B1E — the body's point truncated, then its half-height, 160, off it.
  expect(crossAt({ x: 100.9, y: -40.5, z: -7.9 }, null)).toEqual({ x: 100, y: -40, z: -7 })
  // …the mount's for one inside, whatever its own feet were left at.
  expect(crossAt({ x: 100.9, y: -40.5, z: -7.9 }, { x: 6000.5, y: -192.5, z: -3000 })).toEqual({ x: 6000, y: -32, z: -3000 })
})

// ------------------------------------------------------ what the engine tells

const MOUNT = 1
const AT = { x: 6000, z: -3000 }
const HIGH = 384

const SHELTER = {
  id: MOUNT,
  name: 'SHELTER',
  x: AT.x,
  y: HIGH / 2,
  z: AT.z,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: HIGH, z: 640 },
  contents: null,
  fields: new Int16Array(31)
} as unknown as MapObject

/** Two sides of two on flat ground, a shelter by them, the first turn running. */
const battle = (): { engine: Engine; game: Game; turns: () => number; shotOf: (pig: Pig) => PigShot } => {
  const spot = (x: number, z: number) => ({ x, z, heading: 0 })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(-9000, 9000), spot(-7000, 9000), spot(-9000, -3000), spot(-3000, 3000)],
    turnSeconds: 5
  })
  const flat = (): number => 0
  const bus = createBus()
  let turns = 0
  bus.on((event) => {
    if (event.kind === 'nextTurn') turns++
  })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [SHELTER],
      clips: Array.from({ length: 128 }, () => ({ frameCount: 40, rotations: new Float32Array(40 * 15 * 3) })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  return {
    engine,
    game,
    turns: () => turns,
    shotOf: (pig) => {
      const shot = engine.snapshot().pigs.find((one) => one.id === pig.id)
      if (shot === undefined) throw new Error(`no picture of ${pig.name}`)
      return shot
    }
  }
}

test('R1: the blink goes by the clock of the TURN, back at nought as the next begins', { tag: '@nodata' }, () => {
  // exe: 0x48F4E5 — NextTurn zeroes the clock 0x440B40 reads.
  const { engine, turns } = battle()
  expect(engine.snapshot().turnClock).toBe(engine.snapshot().clock)
  for (let step = 0; turns() === 0 && step < 60 / STEP_SECONDS; step++) engine.update(STEP_SECONDS)
  expect(turns(), 'the next turn').toBe(1)
  const { clock, turnClock } = engine.snapshot()
  expect(clock).toBeGreaterThan(500)
  expect(turnClock).toBeLessThanOrEqual(2)
  for (let step = 0; step < 1 / STEP_SECONDS; step++) engine.update(STEP_SECONDS)
  const later = engine.snapshot()
  expect(later.turnClock - turnClock).toBe(later.clock - clock)
})

test('point 6: a pig inside a building is told of at the building\'s centre', { tag: '@nodata' }, () => {
  const { engine, game, shotOf } = battle()
  const dog = game.players[1].pigs[1]
  expect(shotOf(dog).seat).toBeNull()
  engine.indoors.seat(dog, engine.indoors.all()[0], createLocomotion(engine.query, dog.position.x, dog.position.z, dog.heading))
  const shot = shotOf(dog)
  // exe: 0x440124..0x44018D — the building's stored centre.
  expect(shot).toMatchObject({ sheltered: true, seat: { ...AT, y: -HIGH / 2 } })
  // exe: 0x44E43E..0x44E4F7 — and it has a cross, 160 under that.
  expect(hasCross(shot, { pigClass: dog.pigClass, onTurn: false, ownTurn: false }, 0)).toBe(true)
  expect(crossAt(shot, shot.seat)).toEqual({ ...AT, y: -HIGH / 2 + 160 })
})

// ----------------------------------------------------------- how a view lays them

const ART = { name: 'cross', width: 24, height: 24, rgba: new Uint8Array(24 * 24 * 4).fill(255) }

/** Crosses this far down an eye that looks along −z, in a picture this big. */
const laid = (
  picture: DisplayMode,
  ...at: [x: number, y: number, z: number][]
): { sprites: THREE.Sprite[]; edges: (sprite: THREE.Sprite) => { left: number; top: number; right: number; bottom: number; depth: number } } => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, picture.width / picture.height, 10, 100_000)
  camera.updateMatrixWorld()
  const root = new THREE.Group()
  const art = createTargetCrossArt(root, () => picture, ART)
  art.draw(at.map(([x, y, z], pig): TargetCross => ({ pig, at: { x, y, z }, colour: [255, 0, 0] })))
  root.updateMatrixWorld()
  art.lay(camera)
  return {
    sprites: root.children as THREE.Sprite[],
    edges: (sprite) => {
      const centre = new THREE.Vector3().setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      const scale = new THREE.Vector3().setFromMatrixScale(sprite.matrixWorld)
      const corner = (side: number): THREE.Vector3 =>
        new THREE.Vector3(centre.x - (side * scale.x) / 2, centre.y + (side * scale.y) / 2, centre.z).applyMatrix4(
          camera.projectionMatrix
        )
      const whole = (value: number): number => Math.round(value * 1000) / 1000
      return {
        left: whole(((corner(1).x + 1) / 2) * picture.width),
        top: whole(((1 - corner(1).y) / 2) * picture.height),
        right: whole(((corner(-1).x + 1) / 2) * picture.width),
        bottom: whole(((1 - corner(-1).y) / 2) * picture.height),
        depth: whole(-centre.z)
      }
    }
  }
}

test('points 3, 4: 22 pixels a side about the feet\'s whole pixel, however far and in any picture', { tag: '@nodata' }, () => {
  // exe: 0x440BC8, 0x440BCE; _d3d.dll 0x1000F1DA..0x1000F218.
  expect(CROSS_SIDE).toBe(22)
  for (const [width, height] of [
    [640, 480],
    [1024, 768],
    [1600, 1200]
  ]) {
    for (const far of [500, 3000, 15_000]) {
      const { sprites, edges } = laid({ width, height }, [0, 0, -far])
      const { left, top, right, bottom } = edges(sprites[0])
      expect({ left, top, right, bottom }, `${width} wide, ${far} off`).toEqual({
        left: width / 2 - 11,
        top: height / 2 - 11,
        right: width / 2 + 11,
        bottom: height / 2 + 11
      })
    }
  }
  // The centre's pixel is cut from the top left (0x1000F177, 0x1000F19C): 480 over the depth
  // to a unit, so this one is at 353.6, 225.6.
  const { sprites, edges } = laid({ width: 640, height: 480 }, [70, 30, -1000])
  expect(edges(sprites[0])).toMatchObject({ left: 353 - 11, top: 225 - 11, right: 353 + 11, bottom: 225 + 11 })
})

test('point 5: a cross stands a step from the eye, and of two the nearer pig\'s is over the other', { tag: '@nodata' }, () => {
  // exe: _d3d.dll 0x1000F3C7..0x1000F401 — every corner at the depth 0.0001526.
  // 1000 and 1003 are in one bucket of eight, where the one filed last is drawn first
  // (0x10009193..0x10009198).
  const { sprites, edges } = laid({ width: 640, height: 480 }, [0, 0, -1000], [0, 0, -9000], [0, 0, -1003], [0, 0, -300], [0, 0, 50])
  const order = [0, 1, 2, 3].sort((a, b) => sprites[a].renderOrder - sprites[b].renderOrder)
  expect(order).toEqual([1, 2, 0, 3])
  for (const one of order) {
    const { depth } = edges(sprites[one])
    expect(depth).toBeLessThanOrEqual(CROSS_DEPTH)
    expect(depth).toBeGreaterThan(CROSS_DEPTH - 1)
    expect(sprites[one].material).toMatchObject({ depthTest: true, depthWrite: true, fog: false })
  }
  const depths = order.map((one) => edges(sprites[one]).depth)
  expect(depths).toEqual([...depths].sort((a, b) => b - a))
  expect(new Set(depths).size).toBe(4)
  // Behind the eye there is none (0x1000F135).
  expect(new THREE.Vector3().setFromMatrixScale(sprites[4].matrixWorld).length()).toBe(0)
  // Over the far squares of the effects, under the flakes.
  for (const one of order) {
    expect(sprites[one].renderOrder).toBeGreaterThan(squareOrder(1000, 400))
    expect(sprites[one].renderOrder).toBeLessThan(flakeOrder(FLAKES - 1))
  }
})
