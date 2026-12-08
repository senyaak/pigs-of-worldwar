// PHASE 002 — THE ACTING PIG A BLAST THROWS SPINS BY ITS SPIN ALONE, SCOPE UP
// OR NOT.
//
// The drive (lib/game/battle/driving.ts) writes the acting pig's heading from
// the sights' swing every frame it runs, with no test of whether the pig is in
// the air — so a pig thrown with a gun's scope up could be turned by its aim as
// well as by the blast's spin (lib/game/spin.ts). The exe turns a flying pig by
// its spin and nothing else (`movement/flight-spin.md` § The other turns a pig
// takes in flight: the eject of a mad pig, and landing on another pig). This
// MEASURES which it is here, on the real engine: a rifle drawn, the scope held,
// the pig stood on one of CAMP's mines.
//
// Headless on the real map data, engine-headless style: no app, no renderer.

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { parsePmg, TILE_MINE, TILE_STEP } from '../../src/lib/formats/pmg'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine, STEP_SECONDS } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { give } from '../../src/lib/game/inventory'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { SPIN_UNITS, halveSpin } from '../../src/lib/game/spin'

const MAP = 'CAMP'
/** Skill 7, the rifle: a gun, so the aim view held is the scope. */
const RIFLE = 7

/** The first mine-flagged tile the map has, as the middle of the tile. */
function firstMine(): { x: number; z: number } {
  const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', `${MAP}.PMG`)))
  for (const block of blocks) {
    for (let i = 0; i < block.tiles.length; i++) {
      if ((block.tiles[i].type & TILE_MINE) === 0) continue
      return {
        x: block.x + (i % 4) * TILE_STEP + TILE_STEP / 2,
        z: block.z + Math.floor(i / 4) * TILE_STEP + TILE_STEP / 2
      }
    }
  }
  throw new Error(`${MAP} has no minefield`)
}

test('a blast throws the acting pig with its scope up, and only the spin turns it in the air', async () => {
  test.setTimeout(60_000)
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map: MAP,
    ground: query,
    bodyOf: () => bodyExtent(art.model.positions)
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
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
    bus
  })
  while (engine.dropIn.running()) engine.update(STEP_SECONDS)
  game.cutTurnStart()

  const acting = game.currentPig
  give(acting.carrying, RIFLE, 99)
  acting.holding = RIFLE
  for (let frame = 0; frame < 30; frame++) engine.update(STEP_SECONDS)
  // The scope up, held for the whole of it.
  engine.battle.setSighting(true)
  for (let frame = 0; frame < 30; frame++) engine.update(STEP_SECONDS)
  expect(engine.battle.view().scoped, 'the scope is up').toBe(true)

  // Onto the mine: the next drive treads on it, and its fuse runs out under him.
  const mine = firstMine()
  engine.battle.warp(mine.x, mine.z, acting.heading)
  heard.length = 0
  let frames = 0
  while (!heard.some((event) => event.kind === 'flung' && event.pig === acting.id) && frames < 600) {
    engine.update(STEP_SECONDS)
    frames++
  }
  expect(heard.some((event) => event.kind === 'mineTripped'), 'the mine went off').toBe(true)
  expect(game.currentPig, 'still the acting pig').toBe(acting)

  // Every step of the flight: how far the pig turned, in the exe's 4096ths of a
  // turn a 1/25 s frame (lib/game/spin.ts `spinTurn`).
  const turns: number[] = []
  let was = acting.heading
  while (engine.battle.aloft(acting) && turns.length < 900) {
    engine.update(STEP_SECONDS)
    turns.push(((acting.heading - was) * SPIN_UNITS * FRAME_SECONDS) / (2 * Math.PI * STEP_SECONDS))
    was = acting.heading
  }
  expect(turns.length, 'the pig was in the air').toBeGreaterThan(10)
  // exe: movement/flight-spin.md, 0x46EACA — the flight turns by the spin, a whole
  // number of 4096ths a frame; an aim's swing on top would not be one.
  for (const turn of turns) expect(Math.abs(turn - Math.round(turn))).toBeLessThan(1e-6)
  const units = turns.map((turn) => Math.round(turn))
  expect(units[0], 'the blast spun him').not.toBe(0)
  // exe: 0x47724B..0x47725C, 0x4776D2..0x4776DF — and it only ever changes by a
  // contact's halving, down to the settle's zero (0x471600).
  for (let i = 1; i < units.length; i++) {
    expect([units[i - 1], halveSpin(units[i - 1]), 0]).toContain(units[i])
  }
})
