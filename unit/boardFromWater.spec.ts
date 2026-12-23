// PHASE 002 (domain) — A PIG THAT GETS INTO A MOUNT OUT OF THE WATER: the door's
// clip is an attack, which puts its count of frames in the water to nothing, so it
// is not bitten on the way and may act and open the menu inside. A whole headless
// engine on flat fixture ground, the key pressed the way the input layer presses it
// (`Battle.action`); no installation.
//
// `[exe]`, the disasm repo: `objects/climb-hit.md` § When the arm can run — the
// door's clip holds `[pig+0x2FC]` from the press to its end (0x469743, 0x46E70F),
// and the ground update leaves for 0x470149 while it is up (0x46FE18), zeroing
// `[pig+0x384]` before the water is asked. Inside, states 3 and 4 skip that update
// (`objects/inside-update.md`, 0x46D74F..0x46D761).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import { createLocomotion, restingY } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const MOUNT = 1
/** The pig, facing the mount at (0, 0) from 600 off (0x46CB09). */
const SPOT = { x: 600, z: 0 }
/** Type 4 under the water bit: the tiles under the pig, none under the mount. */
const WATER = 0x24
const wetTile = (x: number, z: number): { type?: number } =>
  x >= 512 && x < 1536 && Math.abs(z) < 1024 ? { type: WATER } : {}
/** The yaw of a hull that faces +x (radians, as the record is parsed). */
const TOWARDS_THE_WATER = -Math.PI / 2
const CLIPS = Array.from({ length: 128 }, (_, index) => {
  const frameCount = index === INOUT_CLIP ? 54 : 20
  return { frameCount, rotations: new Float32Array(frameCount * 15 * 3) }
})

const mount = (name: string, yaw: number): MapObject =>
  ({
    id: MOUNT,
    name,
    x: 0,
    y: 176,
    z: 0,
    yaw,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

interface Scene {
  engine: Engine
  /** The pig in the water, facing the mount. */
  wet: Pig
  /** The other one of its side, far off on dry ground. */
  dry: Pig
  step: (seconds: number) => void
}

/** A while into the turn of the pig in the water, or of the dry one. */
const scene = (name: string, pigClass: Pig['pigClass'], turnOf: 'wet' | 'dry' = 'wet'): Scene => {
  const inWater = { ...SPOT, heading: -Math.PI / 2, body: NO_BODY, pigClass }
  const onLand = { x: -9000, z: 9000, heading: 0, body: NO_BODY }
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['first', 'second'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      ...(turnOf === 'wet' ? [inWater, onLand] : [onLand, inWater]),
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, wetTile),
      terrainArt: [],
      objects: [mount(name, turnOf === 'wet' ? 0 : TOWARDS_THE_WATER)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat, wetTile),
    computer: () => false
  })
  const step = (seconds: number): void => {
    for (let k = 0; k < Math.round(seconds / STEP_SECONDS); k++) engine.update(STEP_SECONDS)
  }
  step(0.4)
  const [first, second] = game.players[0].pigs
  return turnOf === 'wet' ? { engine, wet: first, dry: second, step } : { engine, wet: second, dry: first, step }
}

/** Class 4 is spared by the water in a one-player game (0x47008D); a GRUNT, 0, is
 * bitten every frame it stands in it. */
for (const { kind, pigClass } of [
  { kind: 'a pig the water spares', pigClass: 4 },
  { kind: 'a pig the water bites', pigClass: 0 }
]) {
  for (const name of ['TANK', 'SHELTER', 'AMLAUNCH']) {
    test(`WHEN ${kind} gets into a ${name} out of the water THEN it is not bitten on the way, and may act and open the menu inside`, { tag: '@nodata' }, () => {
      const { engine, wet, step } = scene(name, pigClass)
      // exe: weapons/fire/may-act.md, 0x467A88; turns/kept-turn.md, 0x468BB2.
      expect(engine.battle.view().mayAct, 'in the water it may not act').toBe(false)
      expect(engine.battle.situation().menuShut, 'nor have the menu').toBe(true)
      engine.battle.action(ActionPress.DoorOrPutAway)
      // The press's own step still stands in the water; the clip's do not.
      step(2 * STEP_SECONDS)
      const pressed = wet.health
      step(4)
      expect(engine.indoors.inside(wet)?.id, 'inside').toBe(MOUNT)
      expect(wet.health, 'bitten').toBe(pressed)
      wet.holding = SKILL.TNT
      step(1)
      expect(engine.battle.view().mayAct, 'may act').toBe(true)
      expect(engine.battle.situation().menuShut, 'the menu').toBe(false)
      expect(wet.health).toBe(pressed)
    })
  }
}

test('WHEN a carrier picks a pig up out of the water THEN the water does not bite it on its climb', { tag: '@nodata' }, () => {
  const { engine, wet, dry, step } = scene('CARRY', 0, 'dry')
  // The dry pig at the wheel, and the wet one in the water on the rolling hull's way:
  // fresh in it, for after six frames it swims off by itself (0x47004A,
  // unit/swimAshore.spec.ts).
  const [hull] = engine.indoors.all()
  engine.indoors.seat(dry, hull, createLocomotion(engine.query, dry.position.x, dry.position.z, 0))
  wet.position = { x: -9000, y: 0, z: -9000 }
  engine.battle.setIntent(1, 0, true)
  for (let k = 0; k < 10 / STEP_SECONDS && hull.box.x < 100; k++) step(STEP_SECONDS)
  wet.position = { x: SPOT.x, y: restingY(engine.query, SPOT.x, SPOT.z), z: SPOT.z }
  const climbing = (): boolean => engine.indoors.aboard(MOUNT).includes(wet.id)
  for (let k = 0; k < 10 / STEP_SECONDS && !climbing(); k++) step(STEP_SECONDS)
  expect(climbing(), 'picked up').toBe(true)
  expect(engine.query.isWater(wet.position.x, wet.position.z), 'out of the water').toBe(true)
  // exe: objects/climb-hit.md, 0x46FE18 -> 0x470149 — the chum's clip is an attack
  // as the driver's own is (0x4782B0..0x4782BD).
  const caught = wet.health
  expect(engine.indoors.inside(wet), 'still climbing').toBeNull()
  step(4)
  expect(engine.indoors.inside(wet)?.id, 'inside').toBe(MOUNT)
  expect(wet.health).toBe(caught)
})
