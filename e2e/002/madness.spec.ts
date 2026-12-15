// PHASE 002 — 25 MADNESS in a whole battle: a canister thrown at the acting
// pig's own feet catches it, the pop sets it running, and NO TURN STARTS until
// the last mad pig has stopped. Plain Node, no app, no renderer.
//
// `weapons/gas.md` § MADNESS in the disasm repo. The timer, the run and the
// touch are unit/madness.spec.ts and unit/gas.spec.ts; this is the wiring — the
// canister through the engine's own lobs, the release at its pop
// (lib/game/gas.ts), the run every frame (lib/game/madRun.ts), the post-blow
// wait that holds on it (lib/game/battle/waits.ts) — on a real map. What it
// looks like is e2e/002/madness-paint.spec.ts, its clouds
// e2e/002/gas-cloud.spec.ts.

import path from 'node:path'
import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { loadClips, loadGameText, loadMapObjects, loadModel, loadTerrain } from '../../src/main/assets'
import { nations } from '../../src/lib/game/teams'
import { fielded, mapSquads, musterGame } from '../../src/lib/game/muster'
import { buildQuery, createEngine } from '../../src/lib/game/engine'
import type { Engine } from '../../src/lib/game/engine'
import { createBus } from '../../src/lib/game/events'
import type { BattleEvent } from '../../src/lib/game/events'
import { bodyExtent } from '../../src/lib/game/body'
import type { Game } from '../../src/lib/game/game'
import { MAD_FRAMES } from '../../src/lib/game/madness'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'

const MAP = 'TRENCH'
const FRAME = 1 / 15
const GRUNT = 'pcgru_me'
const MADNESS = 25

interface Built {
  engine: Engine
  game: Game
  heard: BattleEvent[]
}

const build = async (): Promise<Built> => {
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
  // A hotseat: nobody's brain moves anybody, so whatever moves is the madness.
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
  while (engine.dropIn.running()) engine.update(FRAME)
  return { engine, game, heard }
}

test.beforeEach(() => {
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) test.skip(true, `no game install at ${GAME_DIR}`)
})

test('R4: a madness canister at the thrower\'s feet sets it running, and no turn starts until it has stopped', async () => {
  test.setTimeout(120_000)
  const { engine, game, heard } = await build()
  // The turn begun: the beat at its top takes any key past its first second.
  for (let f = 0; f < 5 / FRAME && game.starting; f++) {
    engine.battle.beginTurn()
    engine.update(FRAME)
  }
  expect(game.starting, 'the first turn began').toBe(false)
  const thrower = game.currentPig
  const everyone = game.players.flatMap((player) => player.pigs)
  const from = heard.length
  const start = { ...thrower.position }

  // A bare drop at its own trotters: from frame 15 the canister streams over it.
  thrower.holding = MADNESS
  expect(engine.grenades.throwOne(thrower, 0, 0), 'the canister is thrown').toBe(true)

  let caughtAt = -1
  let looseAt = -1
  let stoppedAt = -1
  let handedAt = -1
  let farthest = 0
  const anyMad = (): boolean => everyone.some((pig) => engine.madness.mad(pig))
  for (let f = 0; f < 60 / FRAME && handedAt < 0; f++) {
    engine.update(FRAME)
    const now = f * FRAME
    const mad = anyMad()
    if (caughtAt < 0 && engine.madness.mad(thrower)) caughtAt = now
    if (looseAt < 0 && engine.madness.loose(thrower)) looseAt = now
    if (looseAt >= 0 && stoppedAt < 0 && !mad) stoppedAt = now
    farthest = Math.max(farthest, Math.hypot(thrower.position.x - start.x, thrower.position.z - start.z))
    if (heard.slice(from).some((event) => event.kind === 'turnBegan')) {
      handedAt = now
      // exe: weapons/gas.md § MADNESS, 0x46D207 — `[0x537FC0] = 1` every frame a
      // timer is up, the first test of the post-blow wait (0x495288): nobody's
      // turn starts while any pig is mad.
      expect(mad, 'a turn began while a pig was still mad').toBe(false)
    }
  }
  console.log(`caught ${caughtAt.toFixed(2)} s, loose ${looseAt.toFixed(2)} s, stopped ${stoppedAt.toFixed(2)} s, handed over ${handedAt.toFixed(2)} s, ran ${farthest.toFixed(0)}`)
  // exe: weapons/gas.md § MADNESS, 0x477B09 — the cloud's touch sets the timer;
  // 0x432D0E -> 0x437600 — the pop releases it.
  expect(caughtAt, 'the thrower was caught by its own cloud').toBeGreaterThanOrEqual(0)
  expect(looseAt, 'the pop released it').toBeGreaterThan(caughtAt)
  expect(heard.slice(from).some((event) => event.kind === 'madLoose'), 'the camera was handed a mad pig').toBe(true)
  // exe: 0x46D47C — released, `Pig::Walk(0x40)` every frame: it ran.
  expect(farthest, 'the mad pig ran').toBeGreaterThan(500)
  // exe: 0x46D218..0x46D23D — the timer ran out (or a hurt cut it, 0x467BE1)…
  expect(stoppedAt, 'the madness ended').toBeGreaterThan(looseAt)
  expect(stoppedAt - looseAt).toBeLessThanOrEqual(MAD_FRAMES * FRAME_SECONDS + 0.5)
  // …and only after it did the turn hand over.
  expect(handedAt, 'the turn handed over').toBeGreaterThanOrEqual(stoppedAt)
})
