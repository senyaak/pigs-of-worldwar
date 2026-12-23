// WHEN the computer's seat asks about a target that moved
// (lib/game/battle/machine.ts): the whole engine on flat ground, its brain
// scripted, the target carried by hand. What the brain answers is
// unit/grunt.spec.ts's, #1012. Pure, no Electron.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { BrainPort } from '../src/lib/game/brainPort'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { bodyPoint } from '../src/lib/game/aiGround'
import { AI_MULL_SECONDS } from '../src/lib/game/ai'
import type { Order } from '../src/lib/game/orders'
import { terrain, terrainBlocks } from './fixture'

interface Scene {
  engine: Engine
  target: Pig
  /** How many times the brain has been asked. */
  asks: () => number
  step: () => void
}

/** The computer's turn: its brain watches the target where the last ask saw it
 * and answers `order`, a re-plan of it with a bare watch, as the brain does. */
const scene = (order: Order): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['ELSIE'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const target = game.players[1].pigs[0]
  let at = bodyPoint(target.position)
  let asks = 0
  let owed = false
  const brain: BrainPort = {
    ask: () => {
      asks++
      owed = true
    },
    thinking: () => false,
    answer: () => {
      if (!owed) return null
      owed = false
      const seen = bodyPoint(target.position)
      const moved = seen.x !== at.x
      at = seen
      return {
        order: moved ? { kind: 'watch' } : order,
        thought: null,
        lateDroppable: false,
        replan: { id: target.id, at }
      }
    },
    drop: () => {},
    reset: () => {},
    close: () => {}
  }
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => side === 0,
    brain
  })
  const one = { engine, target, asks: () => asks, step: () => engine.update(STEP_SECONDS) }
  for (let step = 0; step < 5 / STEP_SECONDS && asks === 0; step++) one.step()
  expect(asks, 'the turn’s first ask').toBe(1)
  return one
}

/** Engine steps in one exe frame of 40 ms, rounded up. */
const FRAME_STEPS = Math.ceil(0.04 / STEP_SECONDS)

/** How many engine steps until the brain has been asked `asks` times. */
const stepsTo = (one: Scene, asks: number): number => {
  for (let step = 1; step <= 60; step++) {
    one.step()
    if (one.asks() === asks) return step
  }
  throw new Error(`asked ${one.asks()} times, not ${asks}`)
}

const FAR_WALK: Order = { kind: 'walkTo', x: 0, z: 6000 }

test('#1012 R1: an order still going is cut within an exe frame of the target’s move, and the arm asked for on the next', { tag: '@nodata' }, () => {
  // exe: ai/kind-10000-inside.md § The re-plan, 0x4441B6..0x44423C; the
  // executor is called once in each 40 ms (0x4416D6).
  const one = scene(FAR_WALK)
  for (let step = 0; step < 30; step++) one.step()
  expect(one.asks(), 'R3: the walk goes on, the target still').toBe(1)
  one.target.position.x += 1
  expect(stepsTo(one, 2), 'the re-plan').toBeLessThanOrEqual(FRAME_STEPS)
  expect(stepsTo(one, 3), 'the arm').toBeLessThanOrEqual(FRAME_STEPS)
  for (let step = 0; step < 30; step++) one.step()
  expect(one.asks(), 'the walk again').toBe(3)
})

test('#1012 R1: a target that keeps moving is thought about once an exe frame', { tag: '@nodata' }, () => {
  // exe: 0x4414E0 once each 40 ms, 25 in a second.
  const one = scene(FAR_WALK)
  one.step()
  const before = one.asks()
  for (let step = 0; step < 60; step++) {
    one.target.position.x += 1
    one.step()
  }
  expect(one.asks() - before).toBeGreaterThanOrEqual(24)
  expect(one.asks() - before).toBeLessThanOrEqual(26)
})

test('#1012 R1: with the hands idle a moved target waits out no mull', { tag: '@nodata' }, () => {
  const one = scene({ kind: 'watch' })
  for (let step = 0; step < FRAME_STEPS; step++) one.step()
  expect(one.asks(), 'the mull').toBe(1)
  one.target.position.x += 1
  for (let step = 0; step < 2 * FRAME_STEPS; step++) one.step()
  expect(one.asks(), 'the re-plan and the arm').toBe(3)
  // The target still, the seat mulls again as it did (docs/ai.md).
  for (let step = 0; step < AI_MULL_SECONDS / STEP_SECONDS / 2; step++) one.step()
  expect(one.asks()).toBe(3)
})
