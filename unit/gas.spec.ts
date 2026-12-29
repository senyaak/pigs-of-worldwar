// PHASE 002 (domain) — the POISON and FREEZE GAS canisters stream. Pure, no
// Electron.
//
// The shape is the exe's (`weapons/gas.md` in the disasm repo): the valve
// opens at frame 15 of the flight and lets a little cloud go every 5th frame;
// each cloud sweeps once — no line of sight, no push — and the first touch
// per throw is the row's points FLAT, the Sneeze and the cloud's bit; every
// later cloud only refreshes the bit. The pop is one last cloud and no blast.
// FREEZE is § FREEZE there: the same canister with kind 26's numbers and the
// cyan 0x5D cloud; MADNESS is § MADNESS, kind 27's numbers and the red 0x5F,
// whose timer and run are unit/madness.spec.ts.

import { test, expect } from '@playwright/test'

import { GAS_OPEN_FRAMES, GAS_PUFF_FRAMES, SNEEZE_CLIP, createGas } from '../src/lib/game/gas'
import { createPoison } from '../src/lib/game/poison'
import { createFreeze } from '../src/lib/game/freeze'
import { MAD_FRAMES, createMadness } from '../src/lib/game/madness'
import { GasCloud } from '../src/lib/game/gasCloud'
import { lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { listen } from '../src/lib/game/battle/listeners'
import type { BattleCore } from '../src/lib/game/battle/core'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createScoreboard } from '../src/lib/game/scoreboard'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { die } from '../src/lib/game/health'
import { UNTURNED } from '../src/lib/game/projectileBody'
import { terrain } from './fixture'
import { noEjects } from './quietWalk'

const GAS = 26
const FREEZE = 24
const MADNESS = 25

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

const canister = (age = 0, skill = GAS): Lobbed => ({
  id: 7,
  skill,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: 0,
  aim: 0,
  fuse: 5,
  age,
  sinceClick: 0,
  weightless: false,
  gravityCount: 0,
  spin: { x: 0, y: 0, z: 0 },
  axes: UNTURNED,
  resting: false,
  unturned: false,
  doused: false,
  sink: null,
  owner: 9
})

const field = (): {
  gas: ReturnType<typeof createGas>
  poison: ReturnType<typeof createPoison>
  freeze: ReturnType<typeof createFreeze>
  madness: ReturnType<typeof createMadness>
  pigs: Pig[]
  heard: BattleEvent[]
} => {
  const pigs: Pig[] = []
  const heard: BattleEvent[] = []
  const poison = createPoison({ training: false }, (event) => heard.push(event))
  const freeze = createFreeze((event) => heard.push(event), () => 0, false)
  const madness = createMadness((event) => heard.push(event))
  const gas = createGas({ pigs: () => pigs, training: false, poison, freeze, madness }, (event) =>
    heard.push(event)
  )
  return { gas, poison, freeze, madness, pigs, heard }
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

test('#609: a cloud nobody threw is one POISON cloud, and pays a pig once an attack', { tag: '@nodata' }, () => {
  const { gas, pigs, heard } = field()
  const pig = pigAt(100, 0)
  pigs.push(pig)
  gas.loose({ x: 0, y: 0, z: 0 })
  // exe: 0x465314..0x465332 — id 0x5E off the row at 0x4C2494: 512, 0, 0x780.
  expect(heard.filter((one) => one.kind === 'gasPuffed')).toMatchObject([{ cloud: GasCloud.Poison, radius: 512, force: 0 }])
  expect(pig.health).toBe(75 - 15)
  // exe: `[pig+0x3B1] & 8`, up until an attack (0x46965E) or the turn's end (0x467ED8).
  gas.loose({ x: 0, y: 0, z: 0 })
  expect(pig.health).toBe(75 - 15)
  gas.unmark()
  gas.loose({ x: 0, y: 0, z: 0 })
  expect(pig.health).toBe(75 - 30)
})

test('#609: the mark is on the pig, so a canister pays nobody another cloud of its kind has', { tag: '@nodata' }, () => {
  const { gas, pigs } = field()
  const pig = pigAt(100, 0)
  pigs.push(pig)
  gas.loose({ x: 0, y: 0, z: 0 })
  // exe: 0x477B2E..0x477B3B — bit 8 of `[pig+0x3B1]`, and nothing about whose cloud.
  gas.stream(canister(fromExeFrames(GAS_OPEN_FRAMES)))
  expect(pig.health).toBe(75 - 15)
  // exe: 0x477922 — the freeze has a bit of its own, 2: twenty more.
  gas.stream({ ...canister(fromExeFrames(GAS_OPEN_FRAMES), FREEZE), id: 2 })
  expect(pig.health).toBe(75 - 15 - 20)
})

test('the valve opens at frame 15 and a cloud goes every 5th', { tag: '@nodata' }, () => {
  const { gas, heard } = field()
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES - 1))
  gas.stream(shot)
  expect(heard).toHaveLength(0)
  // Frame 15: the hiss starts and the first cloud goes.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES)
  gas.stream(shot)
  expect(count(heard, 'gasStreaming')).toBe(1)
  expect(count(heard, 'gasPuffed')).toBe(1)
  // Three strides later: three more clouds, and the hiss is not restarted.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES + 3 * GAS_PUFF_FRAMES)
  gas.stream(shot)
  expect(count(heard, 'gasStreaming')).toBe(1)
  expect(count(heard, 'gasPuffed')).toBe(4)
})

test('#901: on the battle\'s own steps no cloud is late, the one on the frame of the shortest fuse with it', { tag: '@nodata' }, () => {
  // exe: 0x4365A2..0x436601 - a cloud on every fifth count from 15 up, so 29 by
  // 155, however the running sum of a frame's parts drifts here.
  const { gas, heard } = field()
  const shot = canister(0)
  const steps = Math.round(fromExeFrames(155) / STEP_SECONDS)
  for (let step = 0; step < steps; step++) {
    shot.age += STEP_SECONDS
    gas.stream(shot)
  }
  expect(count(heard, 'gasPuffed')).toBe(29)
})

test('the touch is fifteen FLAT, once per throw — later clouds only refresh the bit', { tag: '@nodata' }, () => {
  const { gas, poison, pigs, heard } = field()
  const row = lobOf(GAS)!
  const caught = pigAt(300, 0)
  pigs.push(caught)
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES))
  gas.stream(shot)
  // Fifteen points, flat — the row's own 1920 over the health unit — and the
  // Sneeze over the hit.
  expect(caught.health).toBe(75 - row.damage / 128)
  const bitten = heard.filter((one) => one.kind === 'damaged')
  expect(bitten).toHaveLength(1)
  expect(bitten[0]).toMatchObject({ amount: row.damage / 128, pig: caught.id })
  expect(count(heard, 'gassed')).toBe(1)
  expect(heard.some((one) => one.kind === 'clip' && one.index === SNEEZE_CLIP)).toBe(true)
  expect(count(heard, 'poisoned')).toBe(1)
  expect(poison.poisoned(caught)).toBe(true)
  // Ten more clouds of the same throw: not a point more, not a second sneeze.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES + 10 * GAS_PUFF_FRAMES)
  gas.stream(shot)
  expect(caught.health).toBe(75 - row.damage / 128)
  expect(count(heard, 'gassed')).toBe(1)
  expect(count(heard, 'poisoned')).toBe(1)
})

/** Two pigs on the battle's real bus and listener, the first being played and
 * the second out of its reach, with the canister over whichever a test names. */
const battleField = (): {
  acting: Pig
  other: Pig
  state: BattleState
  touch: (pig: Pig) => void
} => {
  const game = new Game({
    players: [
      { name: 'Tommy', pigNames: ['Nobby'] },
      { name: 'Fritz', pigNames: ['Hans'] }
    ],
    spawns: [
      { x: 0, z: 0, y: 0, body: NO_BODY },
      { x: 3000, z: 0, y: 0, body: NO_BODY }
    ]
  })
  const everyone = game.players.flatMap((player) => player.pigs)
  const [acting, other] = everyone
  acting.health = 75
  other.health = 75
  const bus = createBus()
  const state = createState(game, terrain(() => 0), () => false)
  listen({
    game,
    emit: bus.emit,
    everyone: () => everyone,
    state,
    bus,
    walkHome: { struck: () => {}, hurt: () => {} },
    // A hit calls off whatever is in its fuse: nothing is, here.
    attack: { hurt: () => {} },
    swings: { hurt: () => {} },
    heals: { hurt: () => {} },
    firstAid: { hurt: () => {} },
    shockwave: { hurt: () => {} },
    // The real tally the battle's core carries (lib/game/battle/core.ts):
    // the listener credits every hurt and kill to it.
    scoreboard: createScoreboard(),
    ejects: noEjects()
  } as unknown as BattleCore)
  const poison = createPoison({ training: false }, bus.emit)
  const gas = createGas(
    { pigs: () => everyone, training: false, poison, freeze: createFreeze(bus.emit, () => 0, false), madness: createMadness(bus.emit) },
    bus.emit
  )
  const touch = (pig: Pig): void => {
    const shot = canister(fromExeFrames(GAS_OPEN_FRAMES))
    shot.x = pig.position.x
    gas.stream(shot)
  }
  return { acting, other, state, touch }
}

test('the touch on the pig being played ends its turn, at any health', { tag: '@nodata' }, () => {
  const { acting, state, touch } = battleField()
  expect(state.spent).toBe(false)
  touch(acting)
  // exe: `weapons/gas.md`, 0x477b54 — the touch passes cause 0, as every weapon
  // path does — and `turns/notes.md`, 0x467c56 — cause 0 on the played pig hands
  // the turn on, above every death check, one point being enough.
  expect(acting.health).toBe(75 - lobOf(GAS)!.damage / 128)
  expect(state.spent).toBe(true)
})

test('the touch on another pig leaves the turn alone', { tag: '@nodata' }, () => {
  const { acting, other, state, touch } = battleField()
  touch(other)
  expect(other.health).toBeLessThan(75)
  expect(acting.health, 'out of the cloud').toBe(75)
  // exe: `turns/notes.md`, 0x467c56 — the arm asks that the hurt pig IS the played one.
  expect(state.spent).toBe(false)
})

test('the cloud reaches 80 past its radius along the world\'s axes — and not a corpse', { tag: '@nodata' }, () => {
  const { gas, pigs, heard } = field()
  const row = lobOf(GAS)!
  // exe: movement/box-sphere.md § When it hits, 0x404200; movement/collision-box.md,
  // 0x466F19 — the row's radius and the pig's 80 past it.
  const rim = row.blast + 80
  expect(rim).toBe(592)
  const inside = pigAt(rim - 1, 0, 1)
  const outside = pigAt(rim + 2, 0, 2)
  const dead = pigAt(100, 0, 3)
  die(dead)
  pigs.push(inside, outside, dead)
  gas.stream(canister(fromExeFrames(GAS_OPEN_FRAMES)))
  expect(inside.health).toBeLessThan(75)
  expect(outside.health).toBe(75)
  expect(heard.filter((one) => one.kind === 'damaged')).toHaveLength(1)
})

for (const skill of [GAS, FREEZE, MADNESS]) test(`the pop of ${skill} is one last cloud and NO blast`, { tag: '@nodata' }, () => {
  const { gas, pigs, heard } = field()
  const thrower = pigAt(0, 0, 9)
  thrower.holding = skill
  pigs.push(thrower)
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      gas,
      pose: { boneToWorld: () => ({ x: 0, y: -100, z: 0 }) } as never,
      random: () => 0
    },
    (event) => heard.push(event)
  )
  expect(lobs.throwOne(thrower, 0, 0)).toBe(true)
  // Past its three arming frames, row +0x14 (`weapons/gas.md`): a press while
  // it is still in state 0 is turned away (0x435BB3..0x435BC0,
  // `weapons/missiles.md` § The HAND-DETONATE).
  lobs.update(fromExeFrames(3))
  // The hand detonator: the canister ends the way the fuse would end it.
  lobs.detonateNow(thrower.id)
  // exe: weapons/gas.md, 0x432D2C (POISON's slot), § FREEZE, 0x435AD4 ->
  // 0x432C36 (FREEZE's) and § MADNESS, 0x435AD8 -> 0x432C85 (MADNESS's): one
  // last cloud and the shared pop tail 0x432D72, no 0x54.
  expect(count(heard, 'gasPopped')).toBe(1)
  expect(count(heard, 'gasPuffed')).toBe(1)
  expect(count(heard, 'blasted')).toBe(0)
  expect(lobs.live()).toBe(0)
})

test('R1: 23 CONFUSION GAS has no lob row; 26 POISON keeps the id-416 gas row', { tag: '@nodata' }, () => {
  // measured: docs/facts/weapons/reachable.md — 23 is NOWHERE (no kit, no
  // crate on the 61 maps, no drop, no mount), pinned by
  // e2e/000/skill-sources.spec.ts; exe: weapons/fire/hero-five.md, 0x469580 —
  // neither fire dispatcher has an arm for it. Its build, #222, was closed not
  // planned, so the stand-in burst it had is gone.
  expect(lobOf(23)).toBeNull()
  // exe: weapons/gas.md, the record table — 26 POISON is projectile id 416,
  // kind 28, and it streams the 0x5E cloud (0x4366d6).
  expect(lobOf(GAS)).toMatchObject({ id: 416, kind: 28, gas: GasCloud.Poison })
  // exe: weapons/gas.md, the record table and § FREEZE — 24 FREEZE is id 414,
  // kind 26, streaming 0x5D (0x436628); § MADNESS — 25 MADNESS is id 415, kind
  // 27, streaming 0x5F (0x436671).
  expect(lobOf(FREEZE)).toMatchObject({ id: 414, kind: 26, gas: GasCloud.Freeze })
  expect(lobOf(MADNESS)).toMatchObject({ id: 415, kind: 27, gas: GasCloud.Madness })
})

test('FREEZE streams the cyan 0x5D cloud on the poison\'s own beat', { tag: '@nodata' }, () => {
  const { gas, heard } = field()
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES - 1), FREEZE)
  gas.stream(shot)
  expect(heard).toHaveLength(0)
  // exe: weapons/gas.md § FREEZE — the same dispatcher (0x4365a2, frame 15,
  // every 5th) sends kind 26 to its own arm 0x436628, which spawns 0x5D.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES + 2 * GAS_PUFF_FRAMES)
  gas.stream(shot)
  const clouds = heard.filter((one) => one.kind === 'gasPuffed')
  expect(clouds).toHaveLength(3)
  for (const one of clouds) expect(one).toMatchObject({ cloud: GasCloud.Freeze })
  expect(count(heard, 'gasStreaming')).toBe(1)
})

test('FREEZE: the touch is TWENTY flat once per throw, the Sneeze and the bit — and no poison', { tag: '@nodata' }, () => {
  const { gas, poison, freeze, pigs, heard } = field()
  const row = lobOf(FREEZE)!
  const caught = pigAt(300, 0)
  pigs.push(caught)
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES), FREEZE)
  gas.stream(shot)
  // exe: weapons/gas.md § FREEZE, 0x477922 — the first touch of the throw:
  // `TakeDamage([0x4C244C] = 2560, cause 0)`, twenty points with no falloff call.
  expect(row.damage).toBe(2560)
  expect(caught.health).toBe(75 - 20)
  const bitten = heard.filter((one) => one.kind === 'damaged')
  expect(bitten).toHaveLength(1)
  expect(bitten[0]).toMatchObject({ amount: 20, pig: caught.id, blow: true })
  // exe: 0x4779DF..0x4779F5 — `SetAnim(0x25)`, the sneeze, and the squeal pair.
  expect(heard.some((one) => one.kind === 'clip' && one.index === SNEEZE_CLIP)).toBe(true)
  expect(count(heard, 'gassed')).toBe(1)
  // exe: 0x4779FA — every touch: `[pig+0x3A4] |= 2`, the freeze; bit 8, the
  // poison, is the 0x5E arm's alone (0x477b25).
  expect(freeze.frozen(caught)).toBe(true)
  expect(count(heard, 'frozen')).toBe(1)
  expect(poison.poisoned(caught)).toBe(false)
  // exe: 0x477922 — `[pig+0x3B1] & 2` set: later clouds of the same throw pay
  // nothing, and the bit is only refreshed.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES + 10 * GAS_PUFF_FRAMES)
  gas.stream(shot)
  expect(caught.health).toBe(75 - 20)
  expect(count(heard, 'gassed')).toBe(1)
  expect(count(heard, 'frozen')).toBe(1)
})

test('FREEZE reaches as far as the poison: the sweep\'s own edge', { tag: '@nodata' }, () => {
  const { gas, pigs } = field()
  // exe: weapons/gas.md § FREEZE — kind 26's row: radius 512, as kind 28's;
  // the sweep's edge is the box test's, the pig's 80 past it (0x404200).
  const rim = lobOf(FREEZE)!.blast + 80
  const inside = pigAt(rim - 1, 0, 1)
  const outside = pigAt(rim + 2, 0, 2)
  pigs.push(inside, outside)
  gas.stream(canister(fromExeFrames(GAS_OPEN_FRAMES), FREEZE))
  expect(inside.health).toBe(75 - 20)
  expect(outside.health).toBe(75)
})

test('R1: MADNESS streams the red 0x5F cloud on the poison\'s own beat', { tag: '@nodata' }, () => {
  const { gas, heard } = field()
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES + 2 * GAS_PUFF_FRAMES), MADNESS)
  gas.stream(shot)
  // exe: weapons/gas.md § MADNESS — the dispatcher sends kind 27 to its arm
  // 0x436671, which spawns 0x5F off kind 27's row (radius 512, damage 1920).
  const clouds = heard.filter((one) => one.kind === 'gasPuffed')
  expect(clouds).toHaveLength(3)
  for (const one of clouds) expect(one).toMatchObject({ cloud: GasCloud.Madness })
  expect(lobOf(MADNESS)).toMatchObject({ damage: 1920, blast: 512, force: 0 })
})

test('R1: MADNESS — fifteen flat once per throw and the squeal, no clip, and every touch rewinds the timer', { tag: '@nodata' }, () => {
  const { gas, madness, poison, pigs, heard } = field()
  const caught = pigAt(300, 0)
  pigs.push(caught)
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES), MADNESS)
  gas.stream(shot)
  // exe: weapons/gas.md § MADNESS, 0x477A40 — the first touch of the throw:
  // `TakeDamage([0x4C2474] = 1920, cause 0)`, fifteen points, no falloff call.
  expect(caught.health).toBe(75 - 15)
  const bitten = heard.filter((one) => one.kind === 'damaged')
  expect(bitten).toHaveLength(1)
  expect(bitten[0]).toMatchObject({ amount: 15, pig: caught.id, blow: true })
  // …the squeal (it rides `damaged`, 0x59/0x5A at 70) and NO clip, unlike the
  // other two (0x477A40..0x477B09).
  expect(heard.some((one) => one.kind === 'clip')).toBe(false)
  // exe: 0x477B09 — every touch: bit 4 and the timer at 250, after the damage,
  // so the touch's own fifteen does not cut it (0x467BE1).
  expect(madness.mad(caught)).toBe(true)
  expect(count(heard, 'maddened')).toBe(1)
  expect(poison.poisoned(caught)).toBe(false)
  // `[pig+0x3B1] & 4`: later clouds of the same throw pay nothing.
  shot.age = fromExeFrames(GAS_OPEN_FRAMES + 10 * GAS_PUFF_FRAMES)
  gas.stream(shot)
  expect(caught.health).toBe(75 - 15)
  expect(count(heard, 'damaged')).toBe(1)
  expect(count(heard, 'maddened')).toBe(1)
})

test('R1: a disguised pig is not reached by the madness cloud at all', { tag: '@nodata' }, () => {
  const { gas, madness, pigs } = field()
  const hidden = pigAt(300, 0)
  hidden.hidden = true
  pigs.push(hidden)
  gas.stream(canister(fromExeFrames(GAS_OPEN_FRAMES), MADNESS))
  // exe: weapons/espionage.md § What reaches a hidden pig at all — the hidden
  // pig's body is out of the sweep (0x406A3C..0x406A42) and the decoy's arm
  // excludes 0x5C..0x61 (0x48EB18); the madness arm's own unhide (0x477A3B)
  // is never reached.
  expect(hidden.health).toBe(75)
  expect(madness.mad(hidden)).toBe(false)
  expect(hidden.hidden).toBe(true)
})

test('R2: the madness pop releases every pig, the camera on the last caught one, before its last cloud sweeps', { tag: '@nodata' }, () => {
  const { gas, madness, pigs, heard } = field()
  const first = pigAt(300, 0, 1)
  const second = pigAt(-300, 0, 2)
  const away = pigAt(4000, 0, 3)
  pigs.push(first, second, away)
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES), MADNESS)
  gas.stream(shot)
  expect(madness.loose(first)).toBe(false)
  // exe: weapons/gas.md § MADNESS, 0x432D0E — the pop calls 0x437600 after
  // spawning its last cloud, which sweeps the frame after: released on every
  // pig on the list (0x437616), the camera to each with a timer, the last
  // holding it (0x49EC20).
  away.position = { x: 200, y: 0, z: 0 }
  gas.pop(shot)
  expect(madness.loose(first)).toBe(true)
  expect(madness.loose(second)).toBe(true)
  expect(heard.filter((one) => one.kind === 'madLoose')).toEqual([{ kind: 'madLoose', pig: second.id }])
  // …and the pig only that last cloud caught is mad and already released.
  expect(madness.mad(away)).toBe(true)
  expect(madness.loose(away)).toBe(true)
})

test('R2: a sinking madness canister releases them too, once; a poison pop releases nobody', { tag: '@nodata' }, () => {
  const { gas, madness, pigs, heard } = field()
  const caught = pigAt(300, 0)
  pigs.push(caught)
  const shot = canister(fromExeFrames(GAS_OPEN_FRAMES), MADNESS)
  gas.stream(shot)
  // exe: weapons/gas.md § MADNESS, 0x437D70 — the water arm, behind its kind test.
  gas.quench(shot)
  gas.quench(shot)
  expect(madness.loose(caught)).toBe(true)
  expect(count(heard, 'madLoose')).toBe(1)
  // exe: 0x437D69 — the kind test: a poison canister's end calls no release.
  const other = field()
  const bystander = pigAt(5000, 0)
  other.pigs.push(bystander)
  const poison = canister(fromExeFrames(GAS_OPEN_FRAMES), GAS)
  other.gas.pop(poison)
  other.madness.afflict(bystander)
  expect(other.madness.loose(bystander)).toBe(false)
  expect(MAD_FRAMES).toBe(250)
})
