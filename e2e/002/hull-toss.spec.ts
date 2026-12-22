// PHASE 002 — A PIG RUNNING HOME INTO A TANK SENDS THE TANK FLYING.
//
// `[exe]` `objects/hull-wake.md` in the disasm repo: the one thing that wakes a
// ground hull's body is the touch of a pig walking back in from past the map's edge
// (0x47740A), which tosses it and takes a point off it. Every number is
// unit/hullToss.spec.ts's. Here are the two things only the whole battle can show, on
// OASIS, the first map with a TANK: its driver's keys do nothing until it is down, on
// the engine alone, and the toss is drawn.
//
// Every shipped hull stands too far in for a pig to meet it on dry, open ground
// (`objects/hull-wake.md` § Where the two can meet), so one is parked at the edge,
// where a drive could take it.

import path from 'node:path'
import { existsSync } from 'node:fs'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { swapMap, warp } from '../controller'
import { openBattle } from '../load'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { bodyExtent } from '../../src/lib/game/body'
import { STEP_SECONDS, buildQuery, createEngine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { colliderBox } from '../../src/lib/game/hullCollider'
import { setDownGround, setDownInPlace } from '../../src/lib/game/hullSetDown'
import { cellsOf } from '../../src/lib/game/mapCells'
import { createLocomotion } from '../../src/lib/game/locomotion'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { nations } from '../../src/lib/game/teams'
import { WORLD_LIMIT } from '../../src/lib/game/terrain'
import type { TerrainQuery } from '../../src/lib/game/terrain'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

const MAP = 'OASIS'

/** The hull's centre: inside ±12287, where the drive holds one (0x49BC3D). */
const PARKED_AT = WORLD_LIMIT - 40
/** …lying along the edge, so its length covers the pig's own column of tiles and the
 * pig, making for the next one, meets its corner. */
const ALONG_THE_EDGE = 0
/** Where the pig stands, past the line and short of the bound, ±15871. */
const STANDS_AT = WORLD_LIMIT + 1700

interface Loaded {
  query: TerrainQuery
  terrain: Awaited<ReturnType<typeof loadTerrain>>
  objects: ReturnType<typeof fielded>
}

const load = async (): Promise<Loaded> => {
  const maps = path.join(GAME_DIR, 'Maps')
  const terrain = await loadTerrain(path.join(maps, `${MAP}.PMG`))
  const read = await loadMapObjects(path.join(maps, `${MAP}.POG`))
  return { terrain, objects: fielded(read.objects), query: buildQuery(terrain.blocks, terrain.textures) }
}

/** A tile column on the +z edge with dry, open, near-level ground from well inside the
 * line to past the pig, wide enough for the hull and what it slides over: measured off
 * the map, not written down. */
const openColumn = ({ query, objects }: Loaded): number => {
  let best: { x: number; rough: number } | null = null
  for (let x = -9984; x < 10000; x += 512) {
    let open = !objects.some((one) => Math.abs(one.x - x) < 1400 && one.z > 10400)
    let low = Infinity
    let high = -Infinity
    for (let dx = -900; open && dx <= 900; dx += 150) {
      for (let z = PARKED_AT - 1400; z <= STANDS_AT + 100; z += 100) {
        if (query.isWater(x + dx, z) || !query.walkable(x + dx, z)) open = false
        const height = query.height(x + dx, z)
        low = Math.min(low, height)
        high = Math.max(high, height)
      }
    }
    if (open && (best === null || high - low < best.rough)) best = { x, rough: high - low }
  }
  if (best === null) throw new Error(`${MAP} has no open stretch on its +z edge`)
  return best.x
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("the driver's keys do nothing in the air, and drive it on from where it lands", async () => {
  test.setTimeout(90_000)
  const loaded = await load()
  const chars = path.join(GAME_DIR, 'Chars')
  const clips = await loadClips(chars)
  const teams = nations(await loadGameText(GAME_DIR, 'fetext'))
  const art = await loadModel(path.join(chars, 'british.mad'), 'pcgru_me')
  const x = openColumn(loaded)

  /** The battle with the acting pig in the TANK and another on its way home into it,
   * `walk` held from the touch on; the hull, step by step, from there. */
  const battle = (walk: 0 | 1) => {
    const heard: BattleEvent[] = []
    const { query, terrain, objects } = loaded
    const game = musterGame({
      squads: mapSquads(objects, teams, []),
      map: MAP,
      ground: query,
      bodyOf: () => bodyExtent(art.model.positions)
    })
    const bus = createBus()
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
    const runner = game.players.flatMap((player) => player.pigs).find((pig) => pig !== acting)
    const tank = engine.indoors.all().find((one) => one.mount === 'vehicle')
    if (runner === undefined || tank === undefined) throw new Error(`${MAP} fields no pig or no TANK to spare`)
    engine.indoors.seat(acting, tank, createLocomotion(query, x, 0, 0))
    engine.indoors.driveTo(tank, { ...tank.box, x, z: PARKED_AT, turn: ALONG_THE_EDGE }, [acting])
    engine.indoors.driveTo(tank, setDownInPlace(tank, setDownGround(cellsOf(query))), [acting])
    engine.obstacles.moveTo(tank.id, colliderBox(tank))
    runner.position = { x, y: query.height(x, STANDS_AT), z: STANDS_AT }
    bus.on((event) => void heard.push(event))
    const step = (): void => {
      engine.update(STEP_SECONDS)
    }
    for (let steps = 0; tank.flight === null && steps < 600; steps++) step()
    expect(tank.flight, 'the pig never met the TANK').not.toBeNull()
    const from = { x: tank.box.x, z: tank.box.z }
    engine.battle.setIntent(walk, 0, walk !== 0)
    const path: Spot[] = []
    for (let steps = 0; tank.flight !== null && steps < 900; steps++) {
      step()
      path.push({ x: tank.box.x, y: tank.box.bottom, z: tank.box.z })
    }
    const rested = { x: tank.box.x, z: tank.box.z }
    for (let steps = 0; steps < 30; steps++) step()
    const after = Math.hypot(tank.box.x - rested.x, tank.box.z - rested.z)
    return { path, after, from, rested, runner, heard, inside: engine.indoors.inside(acting)?.id === tank.id }
  }

  const idle = battle(0)
  const held = battle(1)
  expect(held.inside, 'the driver is still in it').toBe(true)
  // exe: 0x49A86D → 0x49A873 — the airborne arm instead of the drive: the same flight,
  // key or no key. The last step is the landing's, when the drive has it again.
  expect(held.path.slice(0, -1)).toEqual(idle.path.slice(0, -1))
  expect(held.path.length).toBe(idle.path.length)
  // …some 400 units or more from where it stood (0x47751F).
  expect(Math.hypot(idle.rested.x - idle.from.x, idle.rested.z - idle.from.z)).toBeGreaterThan(300)
  // …and down, it answers again.
  expect(idle.after).toBe(0)
  expect(held.after).toBeGreaterThan(200)
  // exe: 0x47752F, 0x49A20E — a point a touch, its number over the hull; nothing for
  // the fall, and the pig unhurt (0x477539).
  const numbers = idle.heard.flatMap((event) => (event.kind === 'damaged' ? [event] : []))
  expect(numbers.length).toBeGreaterThan(0)
  expect(numbers.every((one) => one.structure === true && one.amount === 1 && one.pig === undefined)).toBe(true)
})

interface TossDebug {
  standPig(pig: number, x: number, z: number): void
  parkHull(id: number, x: number, z: number, turn: number): void
  hull(id: number): { centre: Spot; centreWorld: Spot; alongWorld: Spot } | null
  faces(): { pig: number }[]
  nodeAt(id: number): Spot | null
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintHull(id: number, live: boolean): void
}

const debug = <R, A>(page: Page, run: (debug: TossDebug, arg: A) => R, arg: A): Promise<R> =>
  page.evaluate(
    ([source, value]) => {
      const { debug } = (window as unknown as { pow: { debug: TossDebug } }).pow
      return (new Function(`return (${source})`)() as (d: TossDebug, a: A) => R)(debug, value as A) as never
    },
    [run.toString(), arg] as const
  )

/** How far apart two pixels may be, over the three channels, and still be the same
 * thing drawn. */
const SAME = 24

test('the TANK is drawn hopping away from the pig', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const loaded = await load()
  const x = openColumn(loaded)
  const tank = loaded.objects.find((one) => one.name === 'TANK')
  if (tank === undefined) throw new Error(`${MAP} places no TANK`)

  await openBattle(page)
  expect(await swapMap(page, MAP)).toBe(true)
  // Any pig but the acting one, standing on its marker.
  const runner = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    const acting = pow.debug.hud().pig
    return pow.debug.squads().flatMap((side) => side.pigs).find((pig) => pig.name !== acting)
  })
  if (runner === undefined) throw new Error(`${MAP} fields one pig`)
  // The acting pig looks on from inside the line, the TANK before it.
  await warp(page, x + 1100, PARKED_AT - 1100, -Math.PI / 4)
  await debug(page, (d, at) => d.parkHull(at.id, at.x, at.z, at.turn), {
    id: tank.id,
    x,
    z: PARKED_AT,
    turn: ALONG_THE_EDGE
  })
  await expect.poll(() => debug(page, (d, id) => d.hull(id)?.centre.z ?? null, tank.id)).toBe(PARKED_AT)
  const parked = await debug(page, (d, id) => d.hull(id), tank.id)
  if (parked === null) throw new Error('the TANK is not drawn')
  await debug(page, (d, at) => d.standPig(at.pig, at.x, at.z), { pig: runner.id, x, z: STANDS_AT })

  // exe: objects/hull-wake.md § The flight — out of its stand by about 95 on the first
  // step and on up: the DRAWN node, Y-down.
  await expect
    .poll(async () => parked.centre.y - ((await debug(page, (d, id) => d.hull(id)?.centre.y ?? null, tank.id)) ?? 0), {
      timeout: 30_000,
      intervals: [15],
      message: 'the TANK was never drawn off the ground'
    })
    .toBeGreaterThan(110)
  await page.screenshot({ path: test.info().outputPath('tank-in-the-air.png') })

  // At rest: its drawn centre stands still, away from where it was.
  let last: Spot = parked.centre
  await expect
    .poll(
      async () => {
        const now = (await debug(page, (d, id) => d.hull(id), tank.id))?.centre ?? last
        const moved = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z)
        last = now
        return moved
      },
      { timeout: 30_000, intervals: [400], message: 'the TANK never came to rest' }
    )
    .toBe(0)
  expect(Math.hypot(last.x - parked.centre.x, last.z - parked.centre.z)).toBeGreaterThan(300)
  await page.screenshot({ path: test.info().outputPath('tank-at-rest.png') })

  // On the canvas: the look at where it rests shows the TANK, drawn and not.
  const share = await debug(
    page,
    (d, at) => {
      const hull = d.hull(at.id)
      if (hull === null) return 0
      const look = hull.centreWorld
      const eye = { x: look.x + hull.alongWorld.x * 1300, y: look.y + 500, z: look.z + hull.alongWorld.z * 1300 }
      const { width, height } = d.lensFrom(eye, look)
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2 + (across * width) / 100), Math.floor(height / 2 + (down * height) / 100)])
        }
      }
      const drawn = d.pixelsFrom(eye, look, spots)
      d.paintHull(at.id, false)
      const without = d.pixelsFrom(eye, look, spots)
      d.paintHull(at.id, true)
      const other = drawn.filter(
        (pixel, i) =>
          Math.abs(pixel[0] - without[i][0]) + Math.abs(pixel[1] - without[i][1]) + Math.abs(pixel[2] - without[i][2]) >
          at.same
      )
      return other.length / drawn.length
    },
    { id: tank.id, same: SAME }
  )
  expect(share, 'the TANK is not in the picture where it rests').toBeGreaterThan(0.5)
  expect(app.errors()).toEqual([])
})
