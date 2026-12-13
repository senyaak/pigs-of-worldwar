// PHASE 002 (headless) — A PIG THAT DROPS ONTO A DECK STANDS ON THE DECK.
//
// ZULUS's marker 45 drops in as the campaign's level opens, and it stands
// on a BRIDG_C2 deck (`movement/born-off-height.md` § Who is born off its
// height, where it is one of the two such markers that drop on the campaign;
// `[measured]` `movement/marker-off-height.py`). A canopy
// that comes down on an object lands through 0x4717D0 and is lifted clear of
// what it touches, never put at the ground's height under it
// (`parachute/object-landing.md` § Landed, 0x4718B1; `movement/collision-box.md`
// § Where the box stands, 0x4798B0) — senyaak/pigs-of-worldwar#660.
//
// Engine-headless, on the real map data: no app, no renderer.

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
import { LIFT_MOST } from '../../src/lib/game/liftClear'
import { restingY } from '../../src/lib/game/locomotion'
import { boxOf, penetrates } from '../../src/lib/game/obstacles'

const FRAME = 1 / 25

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

test('ZULUS: the pig on marker 45 comes down on the bridge deck, not the ground under it', async () => {
  test.setTimeout(120_000)
  const map = 'ZULUS'
  const maps = path.join(GAME_DIR, 'Maps')
  const chars = path.join(GAME_DIR, 'Chars')
  const terrain = await loadTerrain(path.join(maps, `${map}.PMG`))
  const loaded = await loadMapObjects(path.join(maps, `${map}.POG`))
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const objects = fielded(loaded.objects)
  const query = buildQuery(terrain.blocks, terrain.textures)
  const game = musterGame({
    squads: mapSquads(objects, teams, []),
    map,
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
      map,
      parachutes: true
    },
    query,
    seed: 7,
    onChanged: () => {},
    bus
  })

  // measured: movement/born-off-height.md — record 45 drops on the campaign.
  const pig = game.players.flatMap((side) => side.pigs).find((one) => game.recordOf(one.id) === 45)
  if (pig === undefined) throw new Error('ZULUS fields no pig off record 45')
  expect(engine.dropIn.live().some((one) => one.pig === pig)).toBe(true)
  const { x, z } = pig.position

  // measured: movement/born-off-height.md — the deck under it is a BRIDG_C2.
  const deck = objects.find(
    (one) => one.name.toUpperCase() === 'BRIDG_C2' && penetrates(boxOf(one), x, z, 0)
  )
  if (deck === undefined) throw new Error('no BRIDG_C2 under ZULUS record 45')
  const top = boxOf(deck).top
  const ground = restingY(query, x, z)
  expect(top).toBeLessThan(ground)

  for (let frame = 0; frame < 25 * 60 && engine.dropIn.running(); frame++) engine.update(FRAME)
  expect(engine.dropIn.running()).toBe(false)

  // exe: parachute/object-landing.md § Landed, 0x4718B1 → 0x4798B0 — on the
  // deck, lifted at most 128 (64 here) over where it met it; never at the
  // ground's height under the deck.
  expect(pig.position.y).toBeLessThanOrEqual(top)
  expect(pig.position.y).toBeGreaterThanOrEqual(top - LIFT_MOST)
  // exe: 0x4717D0, not the water's 0x471BE0, whatever is under the deck.
  expect(heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
})
