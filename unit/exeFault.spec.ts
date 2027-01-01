// WHERE THE PC EXE CRASHES (lib/game/exeFault.ts): the battle says so once and
// stands still, and the app logs why and quits. Pure, no Electron: the app's
// two ways out are counted, not taken. Which turns fault is the brain's
// (unit/grunt.spec.ts, #822); that the app really closes is
// e2e/002/exe-fault.spec.ts.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { BrainPort } from '../src/lib/game/brainPort'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { RETHINK_NO_TARGET } from '../src/lib/game/exeFault'
import { Game } from '../src/lib/game/game'
import type { Order } from '../src/lib/game/orders'
import { faultLine, listenExeFault } from '../src/renderer/src/ui/battle/exeFault'
import { terrain, terrainBlocks } from './fixture'

/** A brain that answers `order` to everything it is asked. */
const saying = (order: Order): BrainPort => {
  let asked = false
  return {
    ask: () => {
      asked = true
    },
    thinking: () => false,
    answer: () => {
      if (!asked) return null
      asked = false
      return { order, thought: null, lateDroppable: false, replan: null }
    },
    drop: () => {},
    reset: () => {},
    close: () => {}
  }
}

/** The computer's turn on flat ground, its brain answering `order`. */
const battle = (order: Order): { engine: Engine; heard: BattleEvent[] } => {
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
  const flat = (): number => 0
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => side === 0,
    brain: saying(order)
  })
  return { engine, heard }
}

test('#822 R1 WHEN the exe faults THEN the battle says so once and nothing of it is stepped again', { tag: '@nodata' }, () => {
  const faulted = battle({ kind: 'exeFault', fault: RETHINK_NO_TARGET })
  const going = battle({ kind: 'watch' })
  const faults = (): BattleEvent[] => faulted.heard.filter((event) => event.kind === 'exeFaulted')
  // The machine mulls about a second before it is asked (lib/game/ai.ts).
  for (let step = 0; step < 5 / STEP_SECONDS && faults().length === 0; step++) {
    faulted.engine.update(STEP_SECONDS)
    going.engine.update(STEP_SECONDS)
  }
  // exe: ai/rethink-no-target.md § The read — the instruction that faults.
  expect(faults()).toEqual([
    { kind: 'exeFaulted', pig: expect.any(Number), name: 'ELSIE', fault: expect.objectContaining({ address: 0x44477c }) }
  ])
  // exe: library/exception-filter.md § What the player sees — the picture stops
  // on the frame being made: the turn clock stands, no pig moves, and nothing
  // more is said.
  const still = faulted.engine.snapshot()
  const said = faulted.heard.length
  const clock = going.engine.snapshot().timeLeft
  expect(still.timeLeft).toBeCloseTo(clock)
  for (let step = 0; step < 2 / STEP_SECONDS; step++) {
    faulted.engine.update(STEP_SECONDS)
    going.engine.update(STEP_SECONDS)
  }
  expect(faulted.engine.snapshot().timeLeft).toBe(still.timeLeft)
  expect(faulted.engine.snapshot().pigs).toEqual(still.pigs)
  expect(faulted.heard.length).toBe(said)
  // …where the same battle with no fault in it goes on.
  expect(going.engine.snapshot().timeLeft).toBeLessThan(clock - 1)
})

test('#822 R1 WHEN the battle says the exe faulted THEN the app logs why, with the address, and then quits', { tag: '@nodata' }, () => {
  const did: string[] = []
  const bus = createBus()
  listenExeFault(bus, 'GUNS', { log: (line) => did.push(line), quit: () => did.push('quit') })
  bus.emit({ kind: 'fired', skill: 1 })
  expect(did).toEqual([])
  bus.emit({ kind: 'exeFaulted', pig: 3, name: 'ELSIE', fault: RETHINK_NO_TARGET })
  const line = faultLine(RETHINK_NO_TARGET, "ELSIE's turn on GUNS")
  expect(did).toEqual([line, 'quit'])
  // What the owner needs to find the reason by: the address, and where it is
  // written up.
  for (const word of ['0x44477C', '#822', 'docs/facts/exe-fixes.md', 'GUNS', 'ELSIE']) expect(line).toContain(word)
  // The session log takes a line of 512 characters at most (src/main/ipc.ts).
  expect(line.length).toBeLessThan(512)
})
