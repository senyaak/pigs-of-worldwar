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
import { bonePoint } from '../bonePoint'
import type { ModelPoint } from '../bonePoint'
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
import { PuffId } from '../../src/lib/game/hurtPuff'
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
  /** The way the pig faced, and where its head was. */
  heading: number
  head: Point
  /** The head and the snout's row off it, worked out from the clip's own frame. */
  file: { head: ModelPoint; snout: ModelPoint }
}

/** Bone 2, the head, and the snout's row off it.
 * exe: effects/coloured-puffs.md § The point and the direction, 0x46D3F0 — row 7
 * of 0x4D0EE0. */
const HEAD = 2
const SNOUT_ROW: Point = { x: 150, y: 0, z: 0 }
const ORIGIN: Point = { x: 0, y: 0, z: 0 }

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
    const worn = engine.anim.wornBy(pig)
    const head = engine.pose.boneToWorld(pig, HEAD, ORIGIN)
    if (worn.index === null || head === null) throw new Error(`puffed pig ${event.pig} has no pose`)
    const posed = { skeleton: art.skeleton, clip: clips[worn.index], worn }
    puffed.push({
      event,
      from: { ...pig.position },
      heading: pig.heading,
      head,
      file: { head: bonePoint(posed, HEAD, ORIGIN), snout: bonePoint(posed, HEAD, SNOUT_ROW) }
    })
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
  // The turn begun: the beat at its top takes any key past its first half second.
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

/** How near a point has to be to the one worked out from the clip, in world units:
 * the engine turns between two whole frames and `bonePoint` goes straight. */
const NEAR = 1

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
    /** Where a world point is from the pig: ahead of it, and out to its +z side.
     * exe: anim/bone-point.md § The model's own matrix, 0x4410FF..0x441168 — the
     * model's +x goes to (cos h, sin h) and its +z to (−sin h, cos h), the
     * exe's h being a quarter turn less our heading. */
    const offPig = (one: Puffed, at: Point): { ahead: number; side: number } => {
      const x = at.x - one.from.x
      const z = at.z - one.from.z
      const h = Math.PI / 2 - one.heading
      return { ahead: x * Math.cos(h) + z * Math.sin(h), side: z * Math.cos(h) - x * Math.sin(h) }
    }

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

    // The canister thrown at its own trotters, up to its pop: a pig runs only in the
    // wait after the blow (exe: weapons/gas.md § MADNESS, 0x432D0E, 0x46D207), never
    // in a turn still being driven. There the driven pig's stand and the run take
    // turns at its clip, and the idle clip 32 has the head 8 behind the pig's middle.
    pig.holding = MADNESS
    expect(engine.grenades.throwOne(pig, 0, 0), 'the canister is thrown').toBe(true)
    for (let f = 0; f < 20 / FRAME_SECONDS && !engine.madness.loose(pig); f++) engine.update(FRAME_SECONDS)
    expect(engine.madness.loose(pig), 'the pop released it').toBe(true)

    // Let loose, it runs; each time it is turned back to its facing, and every
    // snort of the run is looked at, and the first fart.
    const onItsLegs = (): boolean => !engine.battle.aloft(pig) && !engine.anim.animating(pig)
    const snorts: Puffed[] = []
    let fart: Puffed | undefined
    for (let turn = 0; turn < 60; turn++) {
      engine.madness.afflict(pig)
      // A hop is flown and got up from before it is turned.
      for (let f = 0; f < 5 / FRAME_SECONDS && !onItsLegs(); f++) engine.update(FRAME_SECONDS)
      const all = puffsOver(3)
      snorts.push(...of(all, PuffId.Snort))
      fart ??= of(all, PuffId.Fart)[0]
    }
    if (snorts.length === 0 || fart === undefined) throw new Error('180 frames with no snort or no fart')
    for (const snort of snorts) {
      const { file, head } = snort
      const { at, drift } = snort.event
      // exe: 0x46D3F0, anim/bone-point.md — the head bone where the clip's own frame
      // has it, and row 7, (150, 0, 0), off it along the head, at half size.
      const headOff = offPig(snort, head)
      const puffOff = offPig(snort, at)
      expect(Math.hypot(at.x - head.x, at.y - head.y, at.z - head.z), 'the row off the head').toBeCloseTo(75, 1)
      expect(Math.abs(headOff.ahead - file.head.x), 'the head, ahead').toBeLessThan(NEAR)
      expect(Math.abs(puffOff.ahead - file.snout.x), 'the puff, ahead').toBeLessThan(NEAR)
      expect(Math.abs(puffOff.side - headOff.side - (file.snout.z - file.head.z)), 'the puff, aside of the head').toBeLessThan(NEAR)
      expect(Math.abs(at.y - head.y - (file.snout.y - file.head.y)), 'the puff, below the head').toBeLessThan(NEAR)
      // exe: 0x46D3F0, 0x46D415 — in front of the head and straight ahead. A running
      // pig carries its head ahead of its own middle, so the puff is more than the
      // row's 75 in front of the pig as well ([measured] 94 to 130 over the run's 17
      // frames, clip 0 of MCAP.MAD, by `bonePoint`).
      expect(off(snort)[along]).toBeGreaterThan(75)
      expect(drift[along]).toBeGreaterThanOrEqual(9)
    }
    // exe: 0x475682 — behind the hip. 0x47552B..0x475535 — back facing along x,
    // and forward, through the pig, along z.
    expect(off(fart)[along]).toBeLessThan(0)
    if (along === 'x') expect(fart.event.drift.x).toBeLessThanOrEqual(-9)
    else expect(fart.event.drift.z).toBeGreaterThanOrEqual(9)
  })
}
