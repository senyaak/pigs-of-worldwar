// PHASE 002 (domain) — A DEAD PIG STILL ON A MOUNT'S LIST GETS UP WHEN IT BREAKS
// (#845), and dies again at the turn's end. A whole headless engine on fixture
// ground, the tent broken by a shell of its own; no installation.
//
// `[exe]`, the disasm repo: `objects/dead-pig-put-out.md` — the putter-out
// 0x46A5B0 never reads the pig's state, so it writes state 0 over a dying or a
// gone one (0x46A5EB), draws it (0x46A788), wakes it (0x46A7A3) and puts it back
// in the physics (0x46A7B1). lib/game/revival.ts, lib/game/wreck.ts.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { AiFacts } from '../src/lib/game/ai'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig, isDead, kill, maxHealthFor } from '../src/lib/game/health'
import { give } from '../src/lib/game/inventory'
import { createLocomotion } from '../src/lib/game/locomotion'
import { createNetBattle, heardHere, leavePortOf } from '../src/lib/game/network/netBattle'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { SKILL } from '../src/lib/game/skills'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import { terrain, terrainBlocks } from './fixture'

/** The dying clip's length and every other's: long enough to break a tent in. */
const CLIP_FRAMES = 69
const CLIPS: ClipFrames[] = Array.from({ length: 128 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * 15 * 3)
}))

const TENT = 1
const TANK = 2
/** The tent's middle and the hull's, far enough from each other and from where
 * the pig dies that no blast of this spec's reaches from one to the next. */
const TENT_AT = { x: 0, z: -9000 }
const TANK_AT = { x: 9000, z: -9000 }
/** Where the pig dies, on foot. */
const FELL = { x: 6000, z: 0 }

/** `health`: the record's own field 12, 0 for the class's (0x4A6179..0x4A61AA). */
const mount = (id: number, name: string, { x, z }: { x: number; z: number }, health = 0): MapObject =>
  ({
    id,
    name,
    x,
    y: 176,
    z,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: Object.assign(new Int16Array(31), { 12: health })
  }) as unknown as MapObject

/** Side `side`'s respawn point (field 28 bit 0, 0x4A5F4F..0x4A604D), as
 * unit/respawn.spec.ts makes one. */
const spawnPoint = (id: number, side: number, { x, z }: { x: number; z: number }): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[2] = z
  fields[28] = 1
  return {
    ...mount(id, 'GR_ME', { x, z }),
    y: 0,
    box: { x: 0, y: 0, z: 0 },
    type: 0,
    pitch: 0,
    roll: 0,
    flags: 1 << (8 + side),
    fields
  } as unknown as MapObject
}
const POINT = { x: 6144, z: 6144 }

const OPEN_WATER = 0x24

interface Scene {
  game: Game
  engine: Engine
  able: Pig
  charlie: Pig
  dog: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean) => void
  /** How many of this kind have named `charlie`. */
  count: (kind: BattleEvent['kind']) => number
}

interface Options {
  patches?: Patches
  scoreGame?: ScoreGame
  wet?: boolean
  /** The tent's own health, its class's 25 by default. */
  tentHealth?: number
  /** A network battle of three machines, this one's side the first. */
  network?: boolean
  /** The machine plays every side, and what its brain is told lands here. It
   * never answers. */
  told?: AiFacts[]
}

/** Two sides of two; ABLE's turn, its card cut; CHARLIE is the one that dies. */
const scene = ({ patches = SHIPPED_PATCHES, scoreGame, wet = false, tentHealth, network = false, told }: Options = {}): Scene => {
  const spot = (x: number, z: number) => ({ x, z, heading: 0, body: NO_BODY })
  const game = new Game(
    {
      players: [
        { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
        { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] },
        ...(network ? [{ name: 'THIRD', pigNames: ['EASY'] }] : [])
      ],
      spawns: [spot(-9000, 9000), spot(-7000, 9000), spot(FELL.x, FELL.z), spot(-9000, 0), ...(network ? [spot(-9000, -3000)] : [])]
    },
    scoreGame === undefined ? 1 : 2,
    false,
    scoreGame ?? null
  )
  game.cutTurnStart()
  const flat = (): number => 0
  // Water only round where CHARLIE dies: everybody else stands dry.
  const tiles = (x: number, z: number): { type?: number; texture?: number } =>
    wet && Math.abs(x - FELL.x) < 1024 && Math.abs(z - FELL.z) < 1024 ? { type: OPEN_WATER, texture: 0 } : {}
  const blocks = terrainBlocks(flat, tiles)
  const query = wet
    ? new TerrainQuery(
        blocks,
        buildWaterMask(blocks, [
          {
            width: 2,
            height: 2,
            rgba: new Uint8Array(2 * 2 * 4),
            palette: Uint16Array.from([0x8000 | 0x1234]),
            indices: Uint8Array.from([0, 0, 0, 0])
          }
        ])
      )
    : terrain(flat)
  const net = createNetBattle<number>([1, 2, 3], 1)
  for (const id of [1, 2, 3]) heardHere(net, id)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks,
      terrainArt: [],
      objects: [
        mount(TENT, 'TENT_S', TENT_AT, tentHealth),
        mount(TANK, 'TANK', TANK_AT),
        ...(scoreGame === undefined ? [] : [spawnPoint(3, 0, { x: -6144, z: -6144 }), spawnPoint(4, 1, POINT)])
      ],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => told !== undefined,
    ...(told === undefined
      ? {}
      : {
          brain: {
            ask: (facts) => void told.push(facts),
            answer: () => null,
            thinking: () => false,
            drop: () => {},
            reset: () => {},
            close: () => {}
          }
        }),
    patches,
    ...(network ? { networkGame: true, network: leavePortOf(net) } : {})
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  const [charlie, dog] = game.players[1].pigs
  return {
    game,
    engine,
    able: game.players[0].pigs[0],
    charlie,
    dog,
    heard,
    emit: bus.emit,
    step,
    until: (what, done) => {
      for (let k = 0; k < 30 / STEP_SECONDS && !done(); k++) step()
      expect(done(), what).toBe(true)
    },
    count: (kind) => heard.filter((event) => event.kind === kind && 'pig' in event && event.pig === charlie.id).length
  }
}

const mountOf = ({ engine }: Scene, id: number) => {
  const found = engine.indoors.all().find((one) => one.id === id)
  if (found === undefined) throw new Error(`no mount ${id}`)
  return found
}

/** CHARLIE into the tent, from there into the TANK, out of it, and on foot at
 * `FELL`: 60 from a building into a vehicle keeps the building's node
 * (exe: objects/building-to-vehicle.md; #438). */
const droveOff = (one: Scene): void => {
  const { engine, charlie } = one
  const footing = createLocomotion(engine.query, FELL.x, FELL.z, 0)
  engine.indoors.goIn(charlie, mountOf(one, TENT), footing)
  engine.indoors.goIn(charlie, mountOf(one, TANK), footing)
  engine.indoors.leave(charlie)
  expect([charlie.position.x, charlie.position.z], 'on foot').toEqual([FELL.x, FELL.z])
  expect(engine.indoors.aboard(TENT), 'still on the tent\'s list').toEqual([charlie.id])
}

/** CHARLIE's first death: killed on ABLE's turn, marked as the turn-end pass
 * marks it, its dying clip on. */
const dies = (one: Scene): void => {
  kill(one.charlie, one.emit)
  one.engine.corpses.mark(one.charlie)
  one.until('the dying clip', () => one.count('dying') === 1)
}

const diesOut = (one: Scene): void => {
  dies(one)
  one.until('the body gone', () => one.count('remains') === 1)
}

/** A TANK BAZOOKA's kind of shell, 47, let go on `id`'s roof: forty points,
 * a TENT_S holding twenty-five (0x4C2030; objects/buildings.md). */
const breakMount = (one: Scene, id: number): void => {
  const { box } = mountOf(one, id)
  expect(one.engine.grenades.drop(47, { x: box.x, y: box.top - 60, z: box.z }, 0, 0, 0)).not.toBeNull()
  one.until(`mount ${id} broken`, () => one.heard.some((event) => event.kind === 'wrecked' && event.building === id))
}

/** The TANK's 150 points gone in four shells of forty (exe: 0x49C6B1). */
const breakTank = (one: Scene): void => {
  for (let shell = 0; shell < 3; shell++) {
    const { box } = mountOf(one, TANK)
    one.engine.grenades.drop(47, { x: box.x, y: box.top - 60, z: box.z }, 0, 0, 0)
    one.step(60)
  }
  breakMount(one, TANK)
}

/** CHARLIE from the tent into the TANK, and there it stays: on both lists
 * (exe: objects/building-to-vehicle.md; #438). */
const wentOn = (one: Scene): void => {
  const footing = createLocomotion(one.engine.query, FELL.x, FELL.z, 0)
  one.engine.indoors.goIn(one.charlie, mountOf(one, TENT), footing)
  one.engine.indoors.goIn(one.charlie, mountOf(one, TANK), footing)
}

/** Where the TANK is driven off to: empty ground, far from every blast here. */
const DRIVEN_TO = { x: 3000, z: 6000 }
const driveTank = (one: Scene): void => {
  const tank = mountOf(one, TANK)
  one.engine.indoors.driveTo(tank, { ...tank.box, ...DRIVEN_TO }, one.game.onField())
}

/** ABLE's turn run out. */
const outOfTime = ({ game }: Scene): void => {
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
}

const aloft = ({ engine, charlie }: Scene): boolean => engine.tumbles.has(charlie)

/** `pig`'s way from where it stood: how far, and whether toward (0, 0). */
const hopped = (pig: Pig, from: { x: number; z: number }): { step: number; inward: number } => {
  const dx = pig.position.x - from.x
  const dz = pig.position.z - from.z
  const away = Math.hypot(from.x, from.z)
  const step = Math.hypot(dx, dz)
  return { step, inward: (-dx * from.x - dz * from.z) / (away * step) }
}

test.describe('R1 a dead pig still on the list gets up', () => {
  test('WHEN the building breaks THEN the corpse is back beside where it died, hops, lands and stands with no health', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, charlie, heard } = one
    droveOff(one)
    diesOut(one)
    expect(charlie.gone).toBe(true)
    const lay = { ...charlie.position }
    breakMount(one, TENT)
    // exe: 0x46A5EB — `[pig+0x2EC]` = 0 over state 8; 0x46A788 — drawn again.
    expect(isDead(charlie), 'alive').toBe(false)
    expect(charlie.gone, 'drawn').toBe(false)
    expect(heard.filter((event) => event.kind === 'stoodUp' && event.pig === charlie.id)).toHaveLength(1)
    // exe: 0x46A6F7, 0x46A740, 0x46A783 — 64..127 toward the map's middle, give
    // or take 45°, and 64..127 up: from where IT lay, not from the tent.
    const { step, inward } = hopped(charlie, lay)
    expect(step).toBeGreaterThanOrEqual(64 - 1)
    expect(step).toBeLessThanOrEqual(127 + 1)
    expect(inward).toBeGreaterThanOrEqual(Math.SQRT1_2 - 1e-6)
    expect(lay.y - charlie.position.y).toBeGreaterThan(40)
    // exe: 0x46A7A3 — awake, so its next update makes it fly (0x46D19F, 0x470C70)…
    expect(aloft(one), 'in the air').toBe(true)
    one.until('down', () => !aloft(one))
    // …and the settle writes state 0 (0x471539..0x471544): standing, and the
    // health the death left (0x467D96), which 0x46A5B0 does not write.
    expect(isDead(charlie)).toBe(false)
    expect(charlie.health).toBe(0)
    one.step(120)
    expect(isDead(charlie), 'for as long as the turn lasts').toBe(false)
    expect(charlie.position.y).toBeCloseTo(0, 0)
    expect(one.game.currentPig).toBe(one.able)
    // exe: 0x467ACF..0x467AE4 — `TakeDamage` refuses only states 6, 7 and 8:
    // blows reach it again, and one of cause 0 does not kill it (0x467D1F).
    expect(hurtPig(charlie, 5, false, one.emit)).toBe('hurt')
  })

  test('WHEN it is a vehicle that breaks THEN the same', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, charlie } = one
    // The node a climb cut short leaves on a vehicle's list (objects/climb-hit.md).
    engine.indoors.list(charlie, mountOf(one, TANK))
    diesOut(one)
    const lay = { ...charlie.position }
    breakTank(one)
    // exe: 0x49A1CE — a vehicle's finish calls the same 0x46A5B0.
    expect(isDead(charlie)).toBe(false)
    expect(charlie.gone).toBe(false)
    expect(hopped(charlie, lay).step).toBeGreaterThanOrEqual(64 - 1)
    expect(hopped(charlie, lay).step).toBeLessThanOrEqual(127 + 1)
  })

  test('UNCHANGED: a pig that dies inside is off its mount\'s list, and stays dead', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, charlie } = one
    engine.indoors.goIn(charlie, mountOf(one, TENT), createLocomotion(engine.query, FELL.x, FELL.z, 0))
    kill(charlie, one.emit)
    // exe: 0x467D54..0x467D7E — a death in state 4 or 3 calls the mount's
    // remover (0x43F880, 0x49A3D0).
    expect(engine.indoors.aboard(TENT)).toEqual([])
    breakMount(one, TENT)
    expect(isDead(charlie)).toBe(true)
    expect(one.count('stoodUp')).toBe(0)
  })

  test('WHEN it died inside a TANK that was driven on THEN it gets up where it died, not at the TANK', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, charlie } = one
    wentOn(one)
    const body = engine.indoors.seatedAt(charlie)
    dies(one)
    // exe: 0x467D54..0x467D7E — off the TANK's list alone.
    expect([engine.indoors.aboard(TANK), engine.indoors.aboard(TENT)]).toEqual([[], [charlie.id]])
    driveTank(one)
    // exe: 0x49A59B..0x49A5A2 — the vehicle seats its own list's pigs in state 3
    // and nobody else, so the body stays where the last seat left it
    // (damage/dying-inside.md): there the camera looks, and there it goes off.
    expect(engine.indoors.seatedAt(charlie)).toEqual(body)
    one.until('the body gone', () => one.count('remains') === 1)
    const bang = one.heard.find((event) => event.kind === 'remains' && event.pig === charlie.id)
    expect(bang?.kind === 'remains' ? [bang.at.x, bang.at.z] : null).toEqual([TANK_AT.x, TANK_AT.z])
    breakMount(one, TENT)
    // exe: 0x46A5BA..0x46A5C2 — inside nothing, so no remover, and the hop
    // starts at the body (0x46A5F1..0x46A783).
    expect(isDead(charlie)).toBe(false)
    expect(engine.indoors.inside(charlie), 'in no mount').toBeNull()
    const { step } = hopped(charlie, TANK_AT)
    expect(step).toBeGreaterThanOrEqual(64 - 1)
    expect(step).toBeLessThanOrEqual(127 + 1)
  })

  test('WHEN it was on its own mount\'s list twice THEN that mount\'s break gets it up', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, charlie } = one
    droveOff(one)
    engine.indoors.goIn(charlie, mountOf(one, TENT), createLocomotion(engine.query, FELL.x, FELL.z, 0))
    // exe: 0x43F7F0 — the adder looks for nobody already there.
    expect(engine.indoors.aboard(TENT)).toEqual([charlie.id, charlie.id])
    diesOut(one)
    // exe: 0x43F897..0x43F8DD — the remover takes the first node, and only it.
    expect(engine.indoors.aboard(TENT)).toEqual([charlie.id])
    // exe: 0x459B92..0x459BA1 — not drawn and in no mount, it has no name plate,
    // though it heads the list.
    expect(engine.snapshot().pigs.find((pig) => pig.id === charlie.id)?.housing?.first).toBe(false)
    breakMount(one, TENT)
    expect(isDead(charlie)).toBe(false)
    expect(hopped(charlie, TENT_AT).step).toBeLessThanOrEqual(127 + 1)
  })
})

test('a pig lying dead inside is no pig inside to the computer', { tag: '@nodata' }, () => {
  const told: AiFacts[] = []
  const one = scene({ told })
  const { charlie } = one
  wentOn(one)
  const seen = (): AiFacts['field'][number]['inside'] => {
    told.length = 0
    one.until('the machine asked', () => told.length > 0)
    const field = told[0].field.find((pig) => pig.id === charlie.id)
    if (field === undefined) throw new Error('CHARLIE is not on the field')
    return field.inside
  }
  expect(seen()?.mount, 'alive').toBe('vehicle')
  kill(charlie, one.emit)
  // exe: 0x44910C..0x449122, 0x4497EB..0x4497F0 — the picker's two tests ask for
  // state 3 or 4, and a corpse waiting for the pass is in 6.
  expect(seen(), 'dead').toBeNull()
})

test.describe('R2 it dies again at the turn\'s end', () => {
  test('WHEN the turn ends THEN the camera, the dying, a second blast, boots, its crates and a second kill', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, able, charlie, heard } = one
    // What it took in the battle, which its death spills (exe: 0x46846B).
    expect(give(charlie.carrying, SKILL.TNT, 2)).toBe('taken')
    droveOff(one)
    diesOut(one)
    const crates = (): number => engine.scenery.uncollected().length
    const spilled = crates()
    expect(spilled, 'the first death spilled').toBeGreaterThan(0)
    expect(engine.battle.kills(able.id)).toBe(1)
    breakMount(one, TENT)
    one.until('down', () => !aloft(one))
    heard.length = 0
    outOfTime(one)
    one.until('dead again', () => isDead(charlie))
    // exe: 0x497713 → 0x467EC0 → 0x467D34 — the turn-end pass's TakeDamage(0, 5),
    // the turn still ABLE's: its second kill (0x467E11..0x467E2D).
    expect(one.game.currentPig).toBe(able)
    expect(engine.battle.kills(able.id)).toBe(2)
    // exe: 0x49780B..0x497821 — the pass puts the camera on it.
    expect(engine.snapshot().visited?.pig).toBe(charlie.id)
    one.until('gone again', () => charlie.gone)
    // exe: 0x46FB88 → 0x468232, 0x4688AD — its dying clip, then the blast.
    expect(one.count('dying')).toBe(1)
    expect(heard.filter((event) => event.kind === 'blasted')).toHaveLength(1)
    // exe: 0x468634 — a second pair of boots, on dry ground inside ±0x3000…
    const remains = heard.find((event) => event.kind === 'remains')
    expect(remains?.kind === 'remains' ? remains.boots : null).not.toBeNull()
    // …and the same crates again: the loop reads the slots and writes none
    // (0x46846B..0x46851F).
    expect(crates()).toBe(spilled * 2)
    // It gets no turn, and the battle goes on.
    one.until('the next turn', () => one.game.currentPig !== able)
    expect(one.game.currentPig).toBe(one.dog)
  })

  test('WHEN it lands in water THEN it dies at once', { tag: '@nodata' }, () => {
    const one = scene({ wet: true })
    const { able, charlie } = one
    droveOff(one)
    kill(charlie, one.emit, { drowned: true })
    one.until('the body gone', () => one.count('remains') === 1)
    breakMount(one, TENT)
    expect(isDead(charlie), 'up').toBe(false)
    one.until('down', () => !aloft(one))
    one.step(3)
    // exe: 0x4700E5..0x4700FF — the water's bite, cause 1, kills under a point
    // (0x467D15), with the same kill handler: no turn's end is waited for.
    expect(isDead(charlie)).toBe(true)
    expect(one.count('killed')).toBe(2)
    expect(one.game.currentPig).toBe(able)
    expect(one.game.timeLeft).toBeGreaterThan(1)
  })
})

test('R3 WHEN it was still playing its dying clip THEN it gets up the same way, and only the second death blasts', { tag: '@nodata' }, () => {
  const one = scene()
  const { engine, charlie, heard } = one
  droveOff(one)
  dies(one)
  breakMount(one, TENT)
  // exe: 0x46A5EB over state 7: the dispatcher is called from the state-7 arm
  // alone (0x46FB88), so it never runs for this death.
  expect(isDead(charlie)).toBe(false)
  expect(engine.corpses.live()).toBe(0)
  one.until('down', () => !aloft(one))
  one.step(300)
  expect(one.count('remains'), 'no blast of its own yet').toBe(0)
  expect(isDead(charlie)).toBe(false)
  // It was never off the scene, so nothing puts it back on.
  expect(one.count('stoodUp')).toBe(0)
  heard.length = 0
  outOfTime(one)
  one.until('gone', () => charlie.gone)
  expect(one.count('killed')).toBe(1)
  expect(one.count('remains')).toBe(1)
  expect(heard.filter((event) => event.kind === 'blasted')).toHaveLength(1)
})

test('R4 WHEN it waits at its spawn point in a death match THEN it is back at once, whole, with no canopy', { tag: '@nodata' }, () => {
  const one = scene({ scoreGame: { target: 50 } })
  const { engine, game, charlie } = one
  droveOff(one)
  diesOut(one)
  expect(game.waiting(charlie), 'at its spawn point').toBe(true)
  const from = { ...charlie.position }
  expect([from.x, from.z]).toEqual([POINT.x, POINT.z])
  breakMount(one, TENT)
  // exe: 0x46A5EB over state 1 — on the field before its turn to come back, at
  // the health the respawn gave it (0x4672D7).
  expect(game.waiting(charlie)).toBe(false)
  expect(game.onField()).toContain(charlie)
  expect(charlie.health).toBe(maxHealthFor(charlie.record))
  const { step } = hopped(charlie, from)
  expect(step).toBeGreaterThanOrEqual(64 - 1)
  expect(step).toBeLessThanOrEqual(127 + 1)
  expect(one.count('stoodUp')).toBe(1)
  one.until('down', () => !aloft(one))
  const stands = { ...charlie.position }
  // exe: 0x4973B5, 0x467826 — the drop-in runs on a pig in state 1 alone: the
  // next turn's top leaves it where it stands.
  outOfTime(one)
  one.until('the next turn', () => game.currentPig !== one.able)
  one.step(30)
  expect(engine.dropIn.running()).toBe(false)
  expect(charlie.position.y).toBeCloseTo(stands.y, 0)
  expect(isDead(charlie)).toBe(false)
})

test('R4 WHEN it died inside a TANK THEN it waits at its spawn point in nothing, and gets up there', { tag: '@nodata' }, () => {
  const one = scene({ scoreGame: { target: 50 } })
  const { engine, game, charlie } = one
  wentOn(one)
  diesOut(one)
  expect(game.waiting(charlie), 'at its spawn point').toBe(true)
  // exe: 0x467D7E — the death has cleared its mount.
  expect(engine.indoors.inside(charlie)).toBeNull()
  // …and nothing the TANK does carries it from there (0x49A59B).
  driveTank(one)
  expect([charlie.position.x, charlie.position.z]).toEqual([POINT.x, POINT.z])
  breakMount(one, TENT)
  expect(game.waiting(charlie)).toBe(false)
  // exe: 0x46A5F1..0x46A783 — from the body, which the respawn put at the point
  // (0x46767A).
  const { step } = hopped(charlie, POINT)
  expect(step).toBeGreaterThanOrEqual(64 - 1)
  expect(step).toBeLessThanOrEqual(127 + 1)
})

test('WHEN its own death\'s blast breaks the building THEN it gets up after that death is over', { tag: '@nodata' }, () => {
  // A tent its twenty points break (0x4688AD), one shot at before.
  const one = scene({ tentHealth: 5 })
  const { engine, charlie } = one
  droveOff(one)
  // It died against the tent's wall.
  charlie.position = { x: TENT_AT.x + 400, y: 0, z: TENT_AT.z }
  hurtPig(charlie, charlie.health, false, one.emit)
  outOfTime(one)
  one.until('the tent down', () => one.heard.some((event) => event.kind === 'wrecked'))
  // exe: 0x468232 — state 8 is written before the blast is made, and the
  // building breaks later than that: one whole death, and then the revival.
  expect(one.count('remains')).toBe(1)
  expect(isDead(charlie)).toBe(false)
  expect(charlie.gone).toBe(false)
  const order = one.heard
    .filter((event) => (event.kind === 'remains' || event.kind === 'stoodUp') && event.pig === charlie.id)
    .map((event) => event.kind)
  expect(order).toEqual(['remains', 'stoodUp'])
  // The exe's own stall here, mode 15 waiting for a state 8 that does not come
  // (0x49197C..0x4919B0), is not built: the watch lets go, and the pass that
  // follows kills it again.
  one.until('dead for good', () => one.count('remains') === 2)
  expect(engine.battle.kills(one.able.id)).toBe(2)
  one.until('the next turn', () => one.game.currentPig !== one.able)
})

test('the network case: a departed side\'s seated pig is put out alive', { tag: '@nodata' }, () => {
  const one = scene({ network: true })
  const { engine, charlie } = one
  engine.indoors.goIn(charlie, mountOf(one, TENT), createLocomotion(engine.query, FELL.x, FELL.z, 0))
  engine.battle.depart(1)
  // exe: 0x499170..0x499198 — the dispatcher's kind 4 calls no remover: gone,
  // and still on the tent's list.
  expect(charlie.gone).toBe(true)
  expect(engine.indoors.aboard(TENT)).toEqual([charlie.id])
  breakMount(one, TENT)
  expect(isDead(charlie)).toBe(false)
  expect(charlie.gone).toBe(false)
  // exe: 0x46A5E3 — off the list through its own mount, so from the tent.
  expect(Math.hypot(charlie.position.x - TENT_AT.x, charlie.position.z - TENT_AT.z)).toBeLessThan(400)
})

test('the network case: a departed side\'s pig is not carried by the TANK it sat in', { tag: '@nodata' }, () => {
  const one = scene({ network: true })
  const { engine, game, charlie } = one
  wentOn(one)
  engine.battle.depart(1)
  expect(engine.indoors.aboard(TANK)).toEqual([charlie.id])
  // The whole squad, the removed one too: the exe walks the TANK's list.
  const tank = mountOf(one, TANK)
  engine.indoors.driveTo(tank, { ...tank.box, ...DRIVEN_TO }, game.players[1].pigs)
  // exe: 0x49A59B — it is in state 8 on that list, and is not seated.
  breakMount(one, TENT)
  // exe: 0x46A5CE — its mount was never cleared, so it is off the TANK's list…
  expect(engine.indoors.aboard(TANK)).toEqual([])
  // …and up beside its body.
  expect(isDead(charlie)).toBe(false)
  const { step } = hopped(charlie, TANK_AT)
  expect(step).toBeGreaterThanOrEqual(64 - 1)
  expect(step).toBeLessThanOrEqual(127 + 1)
})

test.describe('R5 the patch', () => {
  test('WHEN it is on THEN a dead pig is passed over, dying or gone, and nothing is drawn for it', { tag: '@nodata' }, () => {
    for (const first of [dies, diesOut]) {
      const one = scene({ patches: { ...SHIPPED_PATCHES, deadPutOut: true } })
      const { charlie } = one
      droveOff(one)
      first(one)
      const lay = { ...charlie.position }
      breakMount(one, TENT)
      expect(isDead(charlie)).toBe(true)
      expect(charlie.position).toEqual(lay)
      expect(aloft(one)).toBe(false)
      one.until('its one death done', () => charlie.gone)
      expect(one.count('remains')).toBe(1)
      expect(one.count('stoodUp')).toBe(0)
    }
  })

  test('…and a living pig on the list still hops out', { tag: '@nodata' }, () => {
    const one = scene({ patches: { ...SHIPPED_PATCHES, deadPutOut: true } })
    droveOff(one)
    breakMount(one, TENT)
    expect(aloft(one)).toBe(true)
  })

  test('the shipped game has it off', { tag: '@nodata' }, () => {
    // docs/facts/exe-fixes.md: the core is the exe with its defects.
    expect(SHIPPED_PATCHES.deadPutOut).toBe(false)
  })
})
