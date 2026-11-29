// PHASE 002 — the pigs that open the level INSIDE, on the shipped maps. Plain
// Node, no app, no renderer.
//
// `[measured]` `objects/getting-inside.md` § Who starts inside, on the shipped
// maps: `start-inside.py` runs the exe's sweep (0x47D4E0) over all 61 POGs, and
// twenty markers on eight maps carry field 28's bit 5. Every one finds a
// building, a different one each, none further than 1347 away, and none a
// vehicle. This spec builds each of those battles the way the app does and asks
// which pigs are inside before anything has moved.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { MAP_NAMES } from '../../src/lib/game/missions'

const GRUNT = 'pcgru_me'

/**
 * Who is inside what at the start, per map — the note's table, by model name,
 * sorted.
 */
const READ: readonly (readonly [(typeof MAP_NAMES)[number], readonly string[]])[] = [
  // 4 Commandos, recs 43..46, in 4 M_TENT1
  ['BRIDGE', ['M_TENT1', 'M_TENT1', 'M_TENT1', 'M_TENT1']],
  // a Gunner, rec 1, in a PILLBOX
  ['FINAL', ['PILLBOX']],
  // 5 Gunners, recs 1..5, in 5 PILLBOXes
  ['FJORDS', ['PILLBOX', 'PILLBOX', 'PILLBOX', 'PILLBOX', 'PILLBOX']],
  // 2 Gunners in 2 BIG_GUNs, and the player's ME_ME marker, rec 20, in an M_TENT2
  ['GUNS', ['BIG_GUN', 'BIG_GUN', 'M_TENT2']],
  // 2 Gunners in 2 BIG_GUNs, and a Hero in a SHELTER
  ['KEEP', ['BIG_GUN', 'BIG_GUN', 'SHELTER']],
  // the player's LE_ME marker, rec 6, in a SHELTER
  ['LIBERATE', ['SHELTER']],
  // a Pyrotechnic, rec 24, in a PILLBOX
  ['SNAKE', ['PILLBOX']],
  // 2 Grunts, recs 15, 16, in 2 PILLBOXes
  ['TWIN', ['PILLBOX', 'PILLBOX']]
]

for (const [map, read] of READ) {
  test(`${map}: the pigs its markers put inside are inside at the start`, async () => {
    test.setTimeout(60_000)
    if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
      test.skip(true, `no game install at ${GAME_DIR}`)
    }
    const maps = path.join(GAME_DIR, 'Maps')
    const chars = path.join(GAME_DIR, 'Chars')
    const terrain = await loadTerrain(path.join(maps, `${map}.PMG`))
    const loaded = await loadMapObjects(path.join(maps, `${map}.POG`))
    const clips = await loadClips(chars)
    const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
    const art = await loadModel(path.join(chars, 'british.mad'), GRUNT)
    const objects = fielded(loaded.objects)
    const query = buildQuery(terrain.blocks, terrain.textures)
    const game = musterGame({
      squads: mapSquads(objects, teams, []),
      map,
      ground: query,
      bodyOf: () => bodyExtent(art.model.positions)
    })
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
      bus: createBus()
    })

    const pigs = engine.snapshot().pigs
    const inside = pigs.filter((pig) => pig.sheltered)
    // Each is seated at its mount's own middle (0x4400B0), which is the mount's
    // record: that is how the spec names what it is in.
    const what = inside.map((pig) => {
      const mount = objects.find((one) => one.x === pig.x && one.z === pig.z)
      if (mount === undefined) throw new Error(`${map}: ${pig.name} is inside nothing on the map`)
      return { mount: mount.name.toUpperCase(), id: mount.id }
    })
    expect(
      what.map((one) => one.mount).sort(),
      `${map}: who is inside what`
    ).toEqual([...read].sort())
    // …a building each (the measured survey: every one a different building).
    expect(new Set(what.map((one) => one.id)).size).toBe(read.length)
    // …the rest are not, and nobody inside is under a canopy or disguised.
    expect(pigs.length).toBeGreaterThan(inside.length)
    for (const pig of inside) {
      expect(pig.underCanopy, `${pig.name} inside is not dropping in`).toBe(false)
      expect(pig.hidden, `${pig.name} inside is not disguised`).toBe(false)
    }
  })
}
