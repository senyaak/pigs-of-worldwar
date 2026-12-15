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
// e2e/002/gas-cloud.spec.ts, its puffs on the canvas e2e/002/madness-puffs.spec.ts;
// here the puffs are held to the real skeleton's head and hip.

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
import { PuffId } from '../../src/lib/game/colouredPuffs'
import type { Point } from '../../src/lib/game/pose'

const MAP = 'TRENCH'
const FRAME = 1 / 15
const GRUNT = 'pcgru_me'
const MADNESS = 25

interface Built {
  engine: Engine
  game: Game
  heard: BattleEvent[]
  /** Every coloured puff, with where its pig stood when it went. */
  puffed: Puffed[]
}

interface Puffed {
  event: Extract<BattleEvent, { kind: 'puffed' }>
  from: Point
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
  const puffed: Puffed[] = []
  bus.on((event) => {
    if (event.kind !== 'puffed') return
    const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === event.pig)
    if (pig === undefined) throw new Error(`puffed pig ${event.pig} is not on the map`)
    puffed.push({ event, from: { ...pig.position } })
  })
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
  return { engine, game, heard, puffed }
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

/** Facing the map's +x, the exe's h = 0, and its +z, h = 0x400. */
const FACINGS = [
  { name: 'along x', heading: Math.PI / 2, along: 'x', aside: 'z' },
  { name: 'along z', heading: 0, along: 'z', aside: 'x' }
] as const

for (const { name, heading, along, aside } of FACINGS) {
  test(`#682 R1 R2 R3 R4: a mad pig facing ${name} steams, snorts and farts off its own head and rump`, async () => {
    test.setTimeout(120_000)
    const { engine, game, puffed } = await build()
    for (let f = 0; f < 5 / FRAME && game.starting; f++) {
      engine.battle.beginTurn()
      engine.update(FRAME)
    }
    const pig = game.currentPig
    /** The sorts of puff it lets go over so many steps from this facing. */
    const puffsOver = (steps: number): Puffed[] => {
      engine.battle.warp(pig.position.x, pig.position.z, heading)
      puffed.length = 0
      for (let i = 0; i < steps; i++) engine.update(FRAME_SECONDS)
      return puffed.filter((one) => one.event.pig === pig.id)
    }
    const of = (all: Puffed[], puff: PuffId): Puffed[] => all.filter((one) => one.event.puff === puff)
    const off = (one: Puffed): Point => ({
      x: one.event.at.x - one.from.x,
      y: one.from.y - one.event.at.y,
      z: one.event.at.z - one.from.z
    })

    // Caught, the canister still flying: it twitches where it stands.
    engine.madness.afflict(pig)
    // The first step's steam comes off whatever the idle clip has the head at, a
    // glance over the shoulder included; the twitch has put its own clip on by the
    // next.
    puffsOver(1)
    const ears = of(puffsOver(3), PuffId.EarSteam)
    // exe: effects/coloured-puffs.md § When the madness makes them, 0x46D466 — both
    // ears, every step.
    expect(ears).toHaveLength(6)
    for (const ear of ears) {
      const { event } = ear
      // exe: § The point and the direction — off the head, on its own side.
      expect(off(ear).y, 'over the hooves by most of a pig').toBeGreaterThan(150)
      expect(Math.abs(off(ear)[aside]), 'out to the side').toBeGreaterThan(15)
      // exe: § The drift is mirrored, 0x47552B..0x475535 — past the OTHER ear
      // facing along x, outward on its own side facing along z.
      const outward = Math.sign(off(ear)[aside]) === Math.sign(event.drift[aside])
      expect(outward, `outward, ${name}`).toBe(along === 'z')
      expect(Math.abs(event.drift[aside])).toBeGreaterThanOrEqual(9)
    }
    // …one ear on each side.
    expect(new Set(ears.slice(0, 2).map((one) => Math.sign(off(one)[aside]))).size).toBe(2)

    // Let loose, it runs; each time it is turned back to its facing, and the first
    // of each puff that comes while it still faces that way is the one looked at.
    let snort: Puffed | undefined
    let fart: Puffed | undefined
    for (let turn = 0; turn < 60 && (snort === undefined || fart === undefined); turn++) {
      engine.madness.afflict(pig)
      engine.madness.release([pig])
      const all = puffsOver(3)
      snort ??= of(all, PuffId.Snort)[0]
      fart ??= of(all, PuffId.Fart)[0]
    }
    if (snort === undefined || fart === undefined) throw new Error('180 frames with no snort or no fart')
    // exe: 0x46D3F0, 0x46D415 — in front of the head and straight ahead.
    expect(off(snort)[along]).toBeGreaterThan(75)
    expect(snort.event.drift[along]).toBeGreaterThanOrEqual(9)
    // exe: 0x475682 — behind the hip. 0x47552B..0x475535 — back facing along x,
    // and forward, through the pig, along z.
    expect(off(fart)[along]).toBeLessThan(0)
    if (along === 'x') expect(fart.event.drift.x).toBeLessThanOrEqual(-9)
    else expect(fart.event.drift.z).toBeGreaterThanOrEqual(9)
  })
}
