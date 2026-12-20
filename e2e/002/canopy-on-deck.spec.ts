// PHASE 002 (headless) — A PIG THAT DROPS ONTO A DECK STANDS ON THE DECK, and
// one that drops BESIDE a wall comes down on the ground.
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
// What it comes down on is what its own box touches, 80 each way (0x479AD0 over
// the contacts of `Pig::OnHit` 0x4775BC, `parachute/object-landing.md`;
// `movement/collision-box.md`) — senyaak/pigs-of-worldwar#659: RIDGE's marker 39
// on a building's floor, and EYRIE's 33 and 34, 112 and more off the walls.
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
import type { Pig } from '../../src/lib/game/game'
import { bodyExtent } from '../../src/lib/game/body'
import { LIFT_MOST } from '../../src/lib/game/liftClear'
import { restingY } from '../../src/lib/game/locomotion'
import { PIG_HALF } from '../../src/lib/game/pigBox'
import { boxOf, isSolid, penetrates } from '../../src/lib/game/obstacles'

const FRAME = 1 / 25

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

/** A map's own battle, its drop about to start. */
const open = async (map: string) => {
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
  return { engine, game, heard, objects, query }
}

/** The pig a map fields off this record. */
const pigOf = ({ game }: Awaited<ReturnType<typeof open>>, record: number): Pig => {
  const pig = game.players.flatMap((side) => side.pigs).find((one) => game.recordOf(one.id) === record)
  if (pig === undefined) throw new Error(`no pig off record ${record}`)
  return pig
}

/** The drop run out, every canopy down. */
const allDown = ({ engine }: Awaited<ReturnType<typeof open>>): void => {
  for (let frame = 0; frame < 25 * 60 && engine.dropIn.running(); frame++) engine.update(FRAME)
  expect(engine.dropIn.running()).toBe(false)
}

test('ZULUS: the pig on marker 45 comes down on the bridge deck, not the ground under it', async () => {
  test.setTimeout(120_000)
  const one = await open('ZULUS')
  const { engine, heard, objects, query } = one
  // measured: movement/born-off-height.md — record 45 drops on the campaign.
  const pig = pigOf(one, 45)
  expect(engine.dropIn.live().some((arrival) => arrival.pig === pig)).toBe(true)
  const { x, z } = pig.position

  // measured: movement/born-off-height.md — the deck under it is a BRIDG_C2.
  const deck = objects.find(
    (one) => one.name.toUpperCase() === 'BRIDG_C2' && penetrates(boxOf(one), x, z, 0)
  )
  if (deck === undefined) throw new Error('no BRIDG_C2 under ZULUS record 45')
  const top = boxOf(deck).top
  const ground = restingY(query, x, z)
  expect(top).toBeLessThan(ground)

  allDown(one)

  // exe: parachute/object-landing.md § Landed, 0x4718B1 → 0x4798B0 — on the
  // deck, lifted at most 128 (64 here) over where it met it; never at the
  // ground's height under the deck.
  expect(pig.position.y).toBeLessThanOrEqual(top)
  expect(pig.position.y).toBeGreaterThanOrEqual(top - LIFT_MOST)
  // exe: 0x4717D0, not the water's 0x471BE0, whatever is under the deck.
  expect(heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
})

test('RIDGE: the pig on marker 39 comes down on the floor of the building it is over', async () => {
  test.setTimeout(120_000)
  const one = await open('RIDGE')
  const pig = pigOf(one, 39)
  const { x, z } = pig.position
  // measured: movement/born-off-height.md § Who is born off its height — the
  // floor STF03PPP, record 27, is under it.
  const floor = one.objects.find((object) => object.id === 27)
  if (floor === undefined) throw new Error('RIDGE has no record 27')
  expect(floor.name.toUpperCase()).toBe('STF03PPP')
  const { top } = boxOf(floor)
  expect(penetrates(boxOf(floor), x, z, 0)).toBe(true)
  allDown(one)
  // exe: parachute/object-landing.md § Landed, 0x4718B1 → 0x4798B0.
  expect(pig.position.y).toBeLessThanOrEqual(top)
  expect(pig.position.y).toBeGreaterThanOrEqual(top - LIFT_MOST)
  // exe: 0x4717D0 — it landed, with the canopy, and was thrown by nothing.
  expect(one.heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
  expect(one.heard.some((event) => event.kind === 'flung')).toBe(false)
})

test('EYRIE: the pigs on markers 33 and 34 come down on the ground beside the walls, not on them', async () => {
  test.setTimeout(120_000)
  const one = await open('EYRIE')
  const beside = [pigOf(one, 33), pigOf(one, 34)]
  for (const pig of beside) {
    // measured: their POG records against the walls' boxes — none within the
    // pig's own 80 (movement/collision-box.md, 0x466F19).
    const { x, z } = pig.position
    expect(one.objects.filter(isSolid).some((object) => penetrates(boxOf(object), x, z, PIG_HALF[0]))).toBe(false)
  }
  allDown(one)
  for (const pig of beside) {
    // exe: parachute/notes.md § Landing — touching nothing else, it lands on
    // the landscape.
    expect(pig.position.y).toBeCloseTo(restingY(one.query, pig.position.x, pig.position.z), 3)
  }
})
