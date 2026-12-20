// PHASE 002 — THE COMPUTER WALKS. Plain Node, no app, no renderer.
//
// Two halves, both on the campaign's first map (ESTU), both needing the
// installed game:
//
// 1. The path search on the map itself, against `ai/path-search.py`'s
//    output for the same map (`ai/path-search.md` § Measured: the campaign's
//    first map): the grid the exe's path object builds round each computer
//    pig, and the two searches the advance asks for its opening goal.
// 2. A whole battle stepped with the machine on every side, until a computer
//    pig walks to shoot — to the first of the exe's choosers to answer, the
//    line of its side's last shot first — and then fires (`ai/walk.md`
//    § The shot's walk), the walk the exe's own bounds test never let it
//    take: the walk's patch is switched on (`[exe-fix]`,
//    lib/game/walkPatch.ts, docs/facts/exe-fixes.md).
// 3. The same battle as shipped, every patch off: the core's search refuses
//    every goal, and no computer pig walks (`ai/walk.md` § The refusal).
//
// The first half runs the search with the patch's bounds test, as the port
// it is checked against does.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { SHIPPED_PATCHES } from '../../src/lib/game/patches'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import { existsForPlayers } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { isSpawnMarker } from '../../src/lib/game/spawns'
import { GRID_FIRST, GRID_LAST, GRID_OFFSET, REACHED, TILE, blocked, buildGrid, wordOf } from '../../src/lib/game/searchGrid'
import type { SearchGrid } from '../../src/lib/game/searchGrid'
import { PIG_CORNER, gridMarks, searchRings } from '../../src/lib/game/searchMarks'
import { Refused, findPath, toWorld } from '../../src/lib/game/pathSearch'
import { passesBounds } from '../../src/lib/game/walkPatch'
import type { Patches } from '../../src/lib/game/patches'
import { stillClock } from '../../src/lib/game/searchClock'
import { Kind } from '../../src/lib/game/lister'

const MAP = 'ESTU'
const FRAME = 1 / 15
const GRUNT = 'pcgru_me'

const haveGame = (): boolean => existsSync(path.join(GAME_DIR, 'warhogs_.exe'))

/** The side a record is on: the high byte of its flags (lib/formats/pog.ts). */
const sideOf = (object: MapObject): number => object.flags >> 8

/** One line per search, in the words `ai/path-search.py` prints. */
const said = (answer: ReturnType<typeof findPath>): string => {
  if (answer === Refused.Unreached) return 'goal not reached by the fill: -1'
  if (answer === Refused.Bounds) return 'refused by the bounds test'
  if (answer.found) {
    const walked = answer.waypoints.map((one) => toWorld(one)).map((one) => `(${one.x}, ${one.z})`)
    return `found, cost ${answer.cost}, legs ${answer.legs}, ${answer.nodes} nodes entered; walked as ${walked.join(' -> ')}`
  }
  const near = toWorld(answer.near)
  return `no path (${answer.nodes} nodes entered); nearest point (${near.x}, ${near.z})`
}

const census = (grid: SearchGrid): string => {
  let free = 0
  let marked = 0
  let reached = 0
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      const word = grid.words[wordOf(tx, tz)]
      if (!blocked(word)) free++
      if (word & 0xf) marked++
      if (word & REACHED) reached++
    }
  }
  return `${free} of 2500 cells free, ${marked} carry an object mark, ${reached} reached by the fill (0x800)`
}

test('the path search on the campaign\'s first map answers what the exe\'s does', async () => {
  if (!haveGame()) test.skip(true, `no game install at ${GAME_DIR}`)
  const maps = path.join(GAME_DIR, 'Maps')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const { objects } = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  const query = buildQuery(terrain.blocks, terrain.textures)
  const flags = (tx: number, tz: number): number => {
    const tile = query.tileAddress(tx * TILE - GRID_OFFSET + TILE / 2, tz * TILE - GRID_OFFSET + TILE / 2)
    return tile === null ? 0 : tile.type
  }
  // The pigs of a one-player game; the computer's are the ones without bit 0
  // of field 28, the opening goal the nearest pig of another side
  // (`ai/path-search.py`, `main`).
  const pigs = objects.filter((one) => isSpawnMarker(one) && existsForPlayers(one, 1))
  const computer = pigs.filter((one) => (one.fields[28] & 1) === 0)
  const lines = (rank: number): string[] => {
    const out: string[] = []
    for (const pig of computer) {
      const enemies = pigs.filter((one) => sideOf(one) !== sideOf(pig))
      const target = enemies.reduce((best, one) =>
        Math.hypot(one.x - pig.x, one.z - pig.z) < Math.hypot(best.x - pig.x, best.z - pig.z) ? one : best
      )
      const start = { x: pig.x + GRID_OFFSET, z: pig.z + GRID_OFFSET }
      const grid = buildGrid(
        flags,
        // As the map places them: no floor or roof is loose yet.
        gridMarks(objects, new Set()),
        { ...start, y: pig.y, size: PIG_CORNER, rank, inVehicle: false },
        1
      )
      out.push(`at (${pig.x}, ${pig.z}): goal (${target.x}, ${target.z}); ${census(grid)}`)
      const others = pigs.filter((one) => one !== pig && one !== target)
      for (const [nodes, reach] of [
        [4, true],
        [3, false]
      ] as const) {
        const answer = findPath(grid, start, target, nodes, reach, searchRings([], others, null), stillClock, passesBounds)
        out.push(`  (${nodes}, ${reach ? 1 : 0}): ${said(answer)}`)
        if (answer !== Refused.Unreached && answer !== Refused.Bounds && answer.found) break
      }
    }
    return out
  }

  // exe: ai/path-search.md § Measured: the campaign's first map — the run at
  // rank 0, line for line (the port agreeing with the exe's own 0x463640
  // under xemu, § the self-test).
  expect(lines(0)).toEqual([
    'at (7424, -8000): goal (6912, -11584); 1537 of 2500 cells free, 131 carry an object mark, 1416 reached by the fill (0x800)',
    '  (4, 1): no path (3 nodes entered); nearest point (7424, -8000)',
    '  (3, 0): no path (2 nodes entered); nearest point (7424, -8000)',
    'at (-4864, -10496): goal (6912, -11584); 1537 of 2500 cells free, 131 carry an object mark, 0 reached by the fill (0x800)',
    '  (4, 1): goal not reached by the fill: -1',
    '  (3, 0): no path (2 nodes entered); nearest point (-4864, -10496)',
    'at (6400, 2880): goal (11264, -6208); 1537 of 2500 cells free, 131 carry an object mark, 1405 reached by the fill (0x800)',
    '  (4, 1): no path (495 nodes entered); nearest point (9472, 4864)',
    '  (3, 0): no path (66 nodes entered); nearest point (6400, 1792)'
  ])
  // …and at rank 4, where the commando wades the water (0x4000): the third
  // pig's straight line is clear at a cost of 56.
  expect(lines(4).slice(6)).toEqual([
    'at (6400, 2880): goal (11264, -6208); 1924 of 2500 cells free, 131 carry an object mark, 1853 reached by the fill (0x800)',
    '  (4, 1): found, cost 56, legs 1, 0 nodes entered; walked as (6400, 2880) -> (11264, -6208)'
  ])
})

/** The campaign's first map, the machine on every side, seed 7. Left without
 * `patches`, the engine plays the shipped set. */
const battleOn = async (
  patches: Patches | undefined
): Promise<{ engine: ReturnType<typeof createEngine>; game: ReturnType<typeof musterGame>; heard: BattleEvent[] }> => {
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
    computer: () => true,
    patches
  })
  while (engine.dropIn.running()) engine.update(FRAME)
  return { engine, game, heard }
}

test('a computer pig walks to shoot, then fires', async () => {
  test.setTimeout(180_000)
  if (!haveGame()) test.skip(true, `no game install at ${GAME_DIR}`)
  // The walk's patch on (lib/game/walkPatch.ts).
  const { engine, game, heard } = await battleOn({ ...SHIPPED_PATCHES, walk: true })

  // Turn after turn until a computer pig decides to walk to shoot.
  let walkAt = -1
  let frames = 0
  while (walkAt < 0 && frames++ < 15 * 60 * 8 && !game.over) {
    const before = heard.length
    engine.update(FRAME)
    walkAt = heard
      .slice(before)
      .findIndex(
        (one) =>
          one.kind === 'aiDecided' &&
          one.order.kind === 'walkPath' &&
          one.thought !== null &&
          one.thought.rung === 'walk-to-shoot'
      )
    if (walkAt >= 0) walkAt += before
  }
  expect(walkAt, 'a computer pig decided to walk to shoot').toBeGreaterThanOrEqual(0)
  const walked = heard[walkAt]
  if (walked.kind !== 'aiDecided' || walked.order.kind !== 'walkPath') throw new Error('not a walk')
  const pig = game.players.flatMap((one) => one.pigs).find((one) => one.id === walked.pig)
  if (pig === undefined) throw new Error(`no pig ${walked.pig}`)
  const goal = walked.order.points[walked.order.points.length - 1]
  const from = { ...walked.at }
  const turn = game.turn

  // Its walk ends and it fires, the same turn.
  let fired = false
  frames = 0
  while (!fired && game.turn === turn && frames++ < 15 * 120) {
    const before = heard.length
    engine.update(FRAME)
    fired = heard.slice(before).some((one) => one.kind === 'fired')
  }
  expect(fired, 'it fired after the walk, the same turn').toBe(true)
  // exe: ai/walk.md § The shot's walk — it walks to the point the first
  // chooser to answer gave (0x447B6A..0x447D07; the line of the side's last
  // shot, 0x448570, is always tried first), and the shot is fired from
  // wherever the walk ended (0x447D48..0x447D81).
  const target = heard
    .slice(walkAt)
    .find((one) => one.kind === 'aiDecided' && one.pig === pig.id && one.order.kind === 'shoot')
  expect(target, 'the shot was the brain\'s own fire order').toBeDefined()
  const gained =
    Math.hypot(goal.x - from.x, goal.z - from.z) - Math.hypot(goal.x - pig.position.x, goal.z - pig.position.z)
  expect(gained, `it walked toward ${goal.x},${goal.z} from ${from.x.toFixed(0)},${from.z.toFixed(0)}`).toBeGreaterThan(256)
  const chose = walked.thought === null ? null : walked.thought.chose
  if (chose === null) throw new Error('the walk to shoot carried no choice')
  // exe: ai/walk.md § Which plans walk (the executor 0x4440F0) — the walk to
  // shoot is a shot's, kind 1: its executor 0x445820 walks through the
  // shot's walk 0x447A50 (0x445B7A).
  expect(chose.kind).toBe(Kind.Shot)
})

test('as shipped, no computer pig walks: it fires from where it stands', async () => {
  test.setTimeout(180_000)
  if (!haveGame()) test.skip(true, `no game install at ${GAME_DIR}`)
  const { engine, game, heard } = await battleOn(undefined)

  // Turn after turn until the machine has fired three times.
  let frames = 0
  const shots = (): number => heard.filter((one) => one.kind === 'fired').length
  while (shots() < 3 && frames++ < 15 * 60 * 8 && !game.over) engine.update(FRAME)
  expect(shots(), 'the machine fired three times').toBeGreaterThanOrEqual(3)
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the core's bounds
  // test refuses every goal the clamp 0x44A170 lets through, so the walk's
  // own search answers −2 on every call and no walk is ordered
  // (0x444A24..0x444A3A); ai/walk-goals.py: all opening walks of the 61 maps
  // refused. The shot is fired from where the pig stands (0x447D48..0x447D81).
  const walks = heard.filter((one) => one.kind === 'aiDecided' && one.order.kind === 'walkPath')
  expect(walks.length, 'no computer pig ordered a walk').toBe(0)
})
