// A NETWORK BATTLE'S SIDE THAT HAS LEFT (#718 R3, R4, R5): its line, its pigs
// taken off without a sound, the turn ended when it was theirs or this
// machine is the last one in, and the leavers handled at every change of turn.
//
// Source, in the disasm repo: `frontend/network-battle-sync.md` § A player who
// leaves (0x4616B0 read whole to 0x4617FC, 0x4618B0, `Game::NextTurn`
// 0x48F4C9..0x48F4FC) and `damage/remains.md` § Kind 4. A whole headless
// engine on flat ground, its network object the pure one
// (lib/game/network/netBattle.ts).

import { test, expect } from '@playwright/test'

import { createEngine, leaveSeedFor } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { createNetBattle, heardHere, heardLeft, leavePortOf } from '../src/lib/game/network/netBattle'
import type { NetBattle } from '../src/lib/game/network/netBattle'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { exeRand, seeded } from '../src/lib/game/random'
import { FIRST_LEFT_LINE, LEFT_LINES } from '../src/lib/game/battle/departure'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0

interface Rig {
  engine: Engine
  game: Game
  net: NetBattle<number>
  heard: BattleEvent[]
}

/** A network battle of `ids.length` machines, a side of two pigs each, this
 * machine `own`, every other machine heard at the start. */
function rig(ids: number[], own: number, patches: Patches = SHIPPED_PATCHES): Rig {
  const game = new Game({
    players: ids.map((id) => ({ name: `TEAM ${id}`, pigNames: [`a${id}`, `b${id}`] })),
    spawns: ids.flatMap((_, side) => [
      { x: 2048 * side, z: 0, heading: 0, pigClass: GRUNT },
      { x: 2048 * side, z: 2048, heading: 0, pigClass: GRUNT }
    ])
  })
  game.cutTurnStart()
  const net = createNetBattle<number>(ids, own)
  for (const id of ids) heardHere(net, id)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    networkGame: true,
    network: leavePortOf(net),
    patches
  })
  return { engine, game, net, heard }
}

/** The lines the bar was handed, in order. */
const lines = (heard: BattleEvent[]): number[] =>
  heard.flatMap((event) => (event.kind === 'sideLeft' ? [event.line] : []))

/** Step until the turn passes, the wait at the turn's end cut short. */
const toNextTurn = ({ engine, heard }: Rig): void => {
  for (let step = 0; step < 60 * 120; step++) {
    if (heard.some((event) => event.kind === 'nextTurn')) return
    engine.battle.cutTurnBeat()
    engine.advance(1)
  }
  throw new Error('the turn never passed')
}

test.describe('the departed side', () => {
  test('R4: a line of gtext 258..270 for the side, and its pigs taken off with nothing more', { tag: '@nodata' }, () => {
    const run = rig([1, 2], 1)
    run.engine.battle.depart(1)
    // exe: 0x4616C0..0x4616D8 — `rand() % 13`, then `add edx, 0x102`.
    expect([FIRST_LEFT_LINE, LEFT_LINES]).toEqual([258, 13])
    const said = run.heard.filter((event) => event.kind === 'sideLeft')
    expect(said).toHaveLength(1)
    expect(said[0]).toMatchObject({ side: 1 })
    expect(lines(run.heard)[0]).toBeGreaterThanOrEqual(258)
    expect(lines(run.heard)[0]).toBeLessThanOrEqual(270)
    // exe: 0x499170..0x499194 — kind 4 on every pig of the side; kind 4 takes
    // it off the map and draws nothing, no blast, no sound, no boots
    // (`damage/remains.md` § Kind 4).
    const side = run.game.players[1].pigs
    expect(side.every((pig) => pig.dead && pig.gone)).toBe(true)
    // exe: 0x46823C — the dispatcher zeroes the health for every kind.
    expect(side.map((pig) => pig.health)).toEqual(side.map(() => 0))
    expect(run.heard.filter((event) => event.kind === 'pigRemoved').map((event) => event.pig)).toEqual(side.map((pig) => pig.id))
    expect(run.heard.some((event) => ['remains', 'killed', 'blasted', 'died'].includes(event.kind))).toBe(false)
    expect(run.game.players[0].pigs.every((pig) => !pig.dead)).toBe(true)
  })

  test('R4: a side departs once; this machine\'s own and one never heard do not', { tag: '@nodata' }, () => {
    const run = rig([1, 2, 3], 1)
    // exe: 0x461719..0x461720 — the player's byte +0x1B clear returns.
    run.engine.battle.depart(0)
    run.engine.battle.depart(2)
    run.engine.battle.depart(2)
    expect(run.heard.filter((event) => event.kind === 'sideLeft').map((event) => (event.kind === 'sideLeft' ? event.side : -1))).toEqual([2])
  })

  test('R4: the acting side departing ends the turn and lets the remote clock go', { tag: '@nodata' }, () => {
    // Side 0 acts at the start; this machine is side 1.
    const run = rig([1, 2], 2)
    run.engine.battle.depart(0)
    // exe: 0x461798..0x4617B4 — `[game+0x541]` = 1 and `Game::EndTurn`.
    expect(run.net.released).toBe(true)
    toNextTurn(run)
    // exe: 0x48F4FC — `Game::NextTurn` clears `[game+0x541]`.
    expect(run.net.released).toBe(false)
  })

  test('R4: another side departing ends the turn only when this machine is the last one in', { tag: '@nodata' }, () => {
    const three = rig([1, 2, 3], 1)
    three.engine.battle.depart(2)
    // exe: 0x4617C6..0x4617ED — the count 2 after it: the turn goes on.
    expect(three.net.players).toBe(2)
    expect(three.net.released).toBe(false)
    const two = rig([1, 2], 1)
    two.engine.battle.depart(1)
    // …the count 1: `[game+0x541]` = 1 and `Game::EndTurn`.
    expect(two.net.players).toBe(1)
    expect(two.net.released).toBe(true)
    toNextTurn(two)
  })

  test('R4: the leavers are handled at the change of turn, their line queued before the bar is cut', { tag: '@nodata' }, () => {
    const run = rig([1, 2, 3], 2)
    heardLeft(run.net, 3, false)
    // The acting side, 0, departs from outside, which ends its turn.
    run.engine.battle.depart(0)
    run.heard.length = 0
    toNextTurn(run)
    // exe: 0x48F4D4 — 0x4618B0 at `Game::NextTurn`, before the bar's cut at
    // 0x48F4F7 (0x45F840), which drops every line still waiting.
    const kinds = run.heard.map((event) => event.kind)
    expect(kinds.indexOf('sideLeft')).toBeGreaterThanOrEqual(0)
    expect(kinds.indexOf('sideLeft')).toBeLessThan(kinds.indexOf('nextTurn'))
    expect(run.net.leavers).toEqual([])
  })

  test('R3: the leavers handled from a step\'s wait', { tag: '@nodata' }, () => {
    const run = rig([1, 2, 3], 1)
    heardLeft(run.net, 3, false)
    // exe: 0x48CF6C — 0x4618B0 past 5 seconds of a step's wait.
    run.engine.battle.handleLeavers()
    expect(run.heard.filter((event) => event.kind === 'sideLeft')).toHaveLength(1)
    expect(run.net.leavers).toEqual([])
  })
})

test.describe('the draw', () => {
  test('R5: the line is drawn first, also for a departure that then returns', { tag: '@nodata' }, () => {
    // Machines of one battle that each saw a different number of ids with no
    // side before the departure.
    const lineAfter = (returns: number): number[] => {
      const run = rig([1, 2], 1)
      // exe: 0x4616C0 — the draw, then 0x4616DE — a side of 0 returns.
      for (let at = 0; at < returns; at++) run.engine.battle.depart(null)
      run.engine.battle.depart(1)
      return lines(run.heard)
    }
    // Each early return moved the shared stream on by one draw, so the line
    // the departure draws is not the same for all six: were the draw after
    // the return, it would be.
    const seen = new Set([0, 1, 2, 3, 4, 5].map((returns) => lineAfter(returns)[0]))
    expect(seen.size).toBeGreaterThan(1)
  })

  test('R5: with the patch, the lines come from a stream of their own, the draw still first', { tag: '@nodata' }, () => {
    const on = { ...SHIPPED_PATCHES, departureDraw: true }
    const run = rig([1, 2], 1, on)
    run.engine.battle.depart(null)
    run.engine.battle.depart(1)
    const own = exeRand(seeded(leaveSeedFor()))
    own()
    // exe-fix: the second draw of the line's own stream.
    expect(lines(run.heard)).toEqual([FIRST_LEFT_LINE + (own() % LEFT_LINES)])
  })
})
