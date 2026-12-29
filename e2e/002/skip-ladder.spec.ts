// PHASE 002 — THE SKIP-TURN LADDER in a whole battle: a computer pig that passes
// four turns running is sent a 29 BAZOOKA crate by parachute as its fifth begins.
// Plain Node, no app, no renderer.
//
// `skills/crate-makers.md` § The skip-turn ladder (0x496E00, 0x496EB7..0x4972F9).
// The rungs, the reset and the team gate are unit/skipLadder.spec.ts; this is
// the wiring — the pass counted at the fire button (lib/game/battle/firing.ts)
// and the crate made at the top of the turn (lib/game/battle/handover.ts) —
// on a real map with every side the machine's, each told to do nothing but pass.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { BrainPort, Decision } from '../../src/lib/game/brainPort'
import type { Game } from '../../src/lib/game/game'
import { amountOf, UNLIMITED } from '../../src/lib/game/inventory'
import { passOrder } from '../../src/lib/game/orders'

const MAP = 'TRENCH'
const FRAME = 1 / 15
const GRUNT = 'pcgru_me'

/** A brain that only ever passes: SKIP TURN in hand, then fired — the computer's
 * own road to a pass (lib/game/orders.ts, `passOrder`). */
const passing = (game: Game): BrainPort => {
  let answer: Decision | null = null
  return {
    ask() {
      // A pass is no plan: nothing for the late drop to cut.
      answer = { order: passOrder(game.currentPig.holding), thought: null, lateDroppable: false, replan: null }
    },
    answer() {
      const given = answer
      answer = null
      return given
    },
    thinking: () => false,
    drop() {
      answer = null
    },
    reset() {
      answer = null
    },
    close() {}
  }
}

test('a computer pig that passes four turns running is sent an unlimited bazooka by parachute', async () => {
  test.setTimeout(240_000)
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    test.skip(true, `no game install at ${GAME_DIR}`)
  }
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), GRUNT)
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: MAP,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrain.blocks,
      terrainArt: terrain.textures,
      objects,
      clips,
      skeleton: art.skeleton,
      map: MAP,
      parachutes: false
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus,
    // exe: 0x496ED6 — the ladder is the computer's side's (`army/team-kind.md`).
    computer: () => true,
    brain: passing(game)
  })
  while (engine.dropIn.running()) engine.update(FRAME)

  // Each pig's turns, counted off the bus.
  const startsOf = (pig: number): number =>
    heard.filter((event) => event.kind === 'turnBegan' && event.pig === pig).length
  let made: Extract<BattleEvent, { kind: 'crateMade' }> | null = null
  let madeAt = 0
  let frames = 0
  // Every pig passes every turn, so the first crate comes to whichever pig is
  // first to start a fifth turn — a pig of the smaller side, which comes round
  // more often.
  while (made === null && frames++ < 15 * 60 * 30) {
    const before = heard.length
    engine.update(FRAME)
    const index = heard.slice(before).findIndex((event) => event.kind === 'crateMade')
    if (index >= 0) {
      madeAt = before + index
      const event = heard[madeAt]
      if (event.kind === 'crateMade') made = event
    }
  }
  const passes = heard.filter((event) => event.kind === 'skillUsed').length
  expect(made, `a crate was made (${passes} passes in all)`).not.toBeNull()
  if (made === null) return
  const owner = game.currentPig
  // exe: 0x496F1D — four passes in a row, so the crate comes as the fifth turn
  // starts: in the handover, before its card starts to count (0x496E00 runs in mode 4,
  // START OF TURN, the pig at `[[game+0x4FC]+0x10]`), which waits for the crate.
  expect(startsOf(owner.id)).toBe(4)
  // …and no pig short of its fifth turn has had one.
  for (const pig of game.players.flatMap((player) => player.pigs)) {
    if (pig !== owner) expect(startsOf(pig.id), pig.name).toBeLessThan(5)
  }
  // exe: 0x496FD9 — model 0x14, CRATE1; 0x496F4A..0x496FA0 — at the pig's position.
  expect(made.name).toBe('CRATE1')
  expect({ x: made.at.x, z: made.at.z }).toEqual({
    x: Math.round(owner.position.x),
    z: Math.round(owner.position.z)
  })

  // exe: 0x496FC8, 0x46450D — held 2560 over the pig, and let go at once.
  const id = made.id
  expect(heard.slice(madeAt)).toContainEqual({ kind: 'shown', id, visible: false })
  expect(heard).toContainEqual({ kind: 'crateSent', id })

  // …and it is the pig's under it as it comes down: 29 BAZOOKA, unlimited
  // (0x496FD3..0x496FD5 push −1, 0x1D).
  const taken = (): boolean => heard.some((event) => event.kind === 'taken' && event.id === id)
  for (let f = 0; f < 15 * 20 && !taken(); f++) engine.update(FRAME)
  expect(taken(), 'the crate was collected').toBe(true)
  // exe: 0x491119..0x4911E0 — before the card counts, which is this pig's fifth.
  expect(startsOf(owner.id)).toBe(4)
  for (let f = 0; f < 15 * 5 && startsOf(owner.id) < 5; f++) engine.update(FRAME)
  expect(startsOf(owner.id), 'its fifth card').toBe(5)
  expect(game.currentPig).toBe(owner)
  expect(heard).toContainEqual({
    kind: 'collected',
    skill: 29,
    amount: UNLIMITED,
    given: UNLIMITED,
    pig: owner.id
  })
  expect(amountOf(owner.carrying, 29)).toBe(UNLIMITED)
  expect(heard.filter((event) => event.kind === 'crateMade')).toHaveLength(1)
})
