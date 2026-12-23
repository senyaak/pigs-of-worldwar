// A pig under a canopy meets a PROJECTILE and a HIDE decoy like any other body —
// senyaak/pigs-of-worldwar#1319.
//
// `[exe]` `parachute/object-landing.md` § The gate, 0x479AD0: a still body's top
// is a landing (0x4717D0), its side or anything on the awake list takes the
// canopy (0x47788A..0x477893). Which projectiles are off that list:
// `weapons/laid-charge-rest.md` (0x4A9E50 at 0x437FAE); that the pairing asks
// nothing of a body's type: `movement/pairing.md`. Where a decoy stands:
// `weapons/espionage.md`, 0x47D31B..0x47D3A6.
//
// The bodies by themselves first, then a headless engine on flat ground at 0,
// for what it lists under the canopies of the opening drop.

import { test, expect } from '@playwright/test'

import { CanopyBodyKind, CanopyTouch, topOf, touchOf } from '../src/lib/game/canopyContact'
import type { CanopyBody } from '../src/lib/game/canopyContact'
import { BUILT_SIDES } from '../src/lib/game/breakableBox'
import { decoyBox } from '../src/lib/game/decoyBox'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Decoy } from '../src/lib/game/hide'
import { DropLift } from '../src/lib/game/parachute'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf, boxBodyOf } from '../src/lib/game/projectileBody'
import { SKILL } from '../src/lib/game/skills'
import { TrippedBy } from '../src/lib/game/trippedMine'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import { bodiesOf } from './canopyFixture'
import { terrain, terrainBlocks } from './fixture'

const AT = { x: 1000, z: 1000 }
/** Half a pig's box across (exe: movement/collision-box.md, 0x466F19). */
const PIG_SIDE = 80

/** The one body of the list, as the engine makes it. */
const listed = (on: Parameters<typeof bodiesOf>[0]): CanopyBody => {
  const [body, ...rest] = bodiesOf(on)({} as Pig, AT.x, AT.z)
  expect(rest).toEqual([])
  if (body === undefined) throw new Error('the canopy is offered no body')
  return body
}

/** The pig straight down onto the middle of it, 20 into its top. */
const downOnto = (body: CanopyBody): CanopyTouch | null => {
  const top = topOf(body, { ...AT, y: 0 })
  return touchOf(body, { ...AT, y: top - 30 }, { ...AT, y: top + 20 })
}

/** The pig drifted in from its −x side with its feet at 0, 5 into it. */
const against = (body: CanopyBody, halfX: number): CanopyTouch | null => {
  const x = AT.x - halfX - PIG_SIDE
  return touchOf(body, { x: x - 15, y: 0, z: AT.z }, { x: x + 5, y: 0, z: AT.z })
}

/** The kinds that are stilled where they lie, and their boxes' sides across and
 * up (exe: weapons/fire/collider-by-kind.md; the mines 0x432226). */
const CHARGES = [
  { what: 'a mine', kind: 38, across: 64, tall: 64 },
  { what: 'an anti-personnel mine', kind: 39, across: 64, tall: 64 },
  { what: 'SUPER TNT', kind: 52, across: 64, tall: 192 },
  { what: 'TNT', kind: 53, across: 64, tall: 128 }
] as const

for (const { what, kind, across, tall } of CHARGES) {
  test(`R1 R2 ${what} at rest: its top is a landing, its side loses the canopy`, { tag: '@nodata' }, () => {
    const body = boxBodyOf(kind, { ...AT, y: -tall / 2 }, UNTURNED)
    const still = listed({ projectiles: [{ moving: false, body }] })
    expect(topOf(still, { ...AT, y: 0 })).toBe(-tall)
    // exe: 0x479AD0 passes it, 0x4717D0.
    expect(downOnto(still)).toBe(CanopyTouch.Landed)
    // exe: 0x479B04..0x479B1D — a side does not look up; 0x47788A..0x477893.
    expect(against(still, across / 2)).toBe(CanopyTouch.Lost)
    // exe: 0x479AD4..0x479B01 — the same one thrown by a blast is awake.
    expect(downOnto(listed({ projectiles: [{ moving: true, body }] }))).toBe(CanopyTouch.Lost)
  })
}

test('R2 a projectile on the awake list loses the canopy whatever its shape, and from above too', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — the null point of a gun's round, a
  // grenade's sphere of 64, the guided missile's box of 64 (0x43225C).
  for (const kind of [12, 1, 34] as const) {
    const body = listed({ projectiles: [{ moving: true, body: bodyOf(kind, { ...AT, y: -100 }, UNTURNED) }] })
    expect(downOnto(body), `kind ${kind}`).toBe(CanopyTouch.Lost)
    // …and one it does not reach is no touch.
    expect(touchOf(body, { ...AT, y: -600 }, { ...AT, y: -550 }), `kind ${kind}`).toBeNull()
  }
})

const decoyOf = (model: string, heading = 0, y = 0): Decoy => ({
  id: 9,
  pig: 3,
  model,
  ...AT,
  y,
  yaw: heading,
  health: 20,
  healBack: false
})

test('R3 a decoy: its top is landed on, its side loses the canopy, whatever it passes for', { tag: '@nodata' }, () => {
  // exe: weapons/espionage.md § Where the decoy stands — twice the half-height
  // over the pig's soles, 96 for a CRATE4, 160 for BUSH1, 352 for TREEG.
  for (const [model, half] of [['CRATE4', 96], ['BUSH1', 160], ['TREEG', 352]] as const) {
    const body = listed({ decoys: [decoyOf(model, 0, -40)] })
    // A prop like any other (0x48D063), not a pickup: its side takes the canopy.
    expect(body).toMatchObject({ kind: CanopyBodyKind.Object, moving: false, pickup: false })
    expect(topOf(body, { ...AT, y: 0 })).toBe(-40 - 2 * half)
    expect(downOnto(body)).toBe(CanopyTouch.Landed)
    const sides = BUILT_SIDES.get(model)
    if (sides === undefined) throw new Error(model)
    expect(against(body, sides[0] / 2)).toBe(CanopyTouch.Lost)
  }
})

test('R3 its box is turned with the pig: a CRATE4 lies its long side across the way the pig faced', { tag: '@nodata' }, () => {
  // exe: 0x47D2CC, 0x47D2D8 hands the constructor the pig's yaw, which turns the
  // body by it less 0x400 (0x48D51F..0x48D54C). Facing +z, this engine's heading
  // 0, is the exe's yaw 0x400: no turn, the 0x100 side along x (0x48D307).
  expect(decoyBox(decoyOf('CRATE4')).turn).toBeCloseTo(0, 6)
  expect(against(listed({ decoys: [decoyOf('CRATE4', 0)] }), 128)).toBe(CanopyTouch.Lost)
  // Facing +x: the 0xC0 side along x, 96 out, and at 128 there is nothing.
  const turned = listed({ decoys: [decoyOf('CRATE4', Math.PI / 2)] })
  expect(against(turned, 128)).toBeNull()
  expect(against(turned, 96)).toBe(CanopyTouch.Lost)
  // An eighth the other way: the exe's yaw goes against this engine's heading.
  expect(decoyBox(decoyOf('CRATE4', -Math.PI / 4)).turn).toBeCloseTo(Math.PI / 4, 6)
})

interface Rig {
  engine: Engine
  /** The pig that drops. */
  pig: Pig
  /** …and one of the other side, standing well off. */
  other: Pig
  heard: BattleEvent[]
  /** Where a muzzle is, for a missile let go of. */
  hand: Point
}

/** A headless battle, its opening drop about to start: one pig over `at`, every
 * tile of the ground of `type`. */
const rig = ({ other = { x: 9000, z: 9000 }, at = AT, type = 0 } = {}): Rig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }],
    spawns: [{ ...at, drop: DropLift.Pass }, other]
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const hand: Point = { x: 0, y: 0, z: 0 }
  const flat = (): number => 0
  const tile = (): { type: number } => ({ type })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: true
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(flat, tile),
    pose: { boneToWorld: () => ({ ...hand }) }
  })
  const [a, b] = game.players.flatMap((player) => player.pigs)
  return { engine, pig: a, other: b, heard, hand }
}

const stepUntil = ({ engine }: Rig, done: () => boolean): void => {
  for (let step = 0; step < 60 * 60 && !done(); step++) engine.update(STEP_SECONDS)
  expect(done()).toBe(true)
}

/** Down to where the pig's feet are at most `up` over the ground. */
const downTo = (one: Rig, up: number): void => stepUntil(one, () => one.pig.position.y >= -up)

const cut = ({ heard, pig }: Rig): boolean => heard.some((event) => event.kind === 'dropCut' && event.pig === pig.id)
/** What its canopy ended in: a landing, or the throw (0x470C70). */
const ending = (one: Rig): { landed: boolean; thrown: boolean } => {
  stepUntil(one, () => cut(one))
  return {
    landed: one.heard.some((event) => event.kind === 'dropLanded' && event.pig === one.pig.id),
    thrown: one.heard.some((event) => event.kind === 'flung' && event.pig === one.pig.id)
  }
}

test('R1 WHEN it comes down on a laid mine THEN it stands on it, and the mine neither goes off nor hurts it', { tag: '@nodata' }, () => {
  const one = rig()
  const health = one.pig.health
  expect(one.engine.mines.put({ ...AT, y: 0 }, 0)).toBe(true)
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: 0x432226 — a box of 64 on the ground; the lift has nothing to clear.
  expect(one.pig.position).toEqual({ ...AT, y: -64 })
  // exe: 0x4384DF — the mine is only stilled again; 0x478735..0x478756 — the
  // pig's side turns a mine away.
  expect(one.engine.mines.laid()).toHaveLength(1)
  expect(one.engine.mines.live()).toBe(0)
  expect(one.pig.health).toBe(health)
})

test('R1 WHEN it comes down on TNT that lies with its fuse running THEN it stands on it', { tag: '@nodata' }, () => {
  const one = rig()
  downTo(one, 600)
  expect(one.engine.grenades.drop(SKILL.TNT, { ...AT, y: 0 }, 0, 0, 0)).not.toBeNull()
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: weapons/laid-charge-rest.md — kind 53's box is 128 tall.
  expect(one.pig.position).toEqual({ ...AT, y: -128 })
  expect(one.engine.grenades.all()).toHaveLength(1)
})

test('R1 WHEN it comes down on a mine that lies set off THEN it stands on it until it bursts', { tag: '@nodata' }, () => {
  const one = rig()
  one.engine.mines.put({ ...AT, y: 0 }, 0)
  downTo(one, 300)
  // The pig is over it, so it is refused its tile and runs its fuse there
  // (exe: weapons/tripped-mine.md, off the awake list since it was laid).
  one.engine.mines.bedAll()
  expect(one.engine.mines.live()).toBe(1)
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  expect(one.pig.position).toEqual({ ...AT, y: -64 })
  expect(one.engine.mines.live()).toBe(1)
})

test('R2 WHEN it comes down on a grenade lying on the ground THEN the canopy is lost: a grenade never sleeps', { tag: '@nodata' }, () => {
  const one = rig()
  downTo(one, 400)
  // exe: 0x4322BF — on the awake list from its birth.
  expect(one.engine.grenades.drop(SKILL.GRENADE, { ...AT, y: -10 }, 0, 0, 0)).not.toBeNull()
  expect(ending(one)).toEqual({ landed: false, thrown: true })
  // Let go of over the ground, at the grenade's top at the lowest: its sphere
  // is 64 (exe: weapons/fire/collider-by-kind.md).
  const thrown = one.heard.find((event) => event.kind === 'landed' && event.pig === one.pig.id)
  if (thrown === undefined || thrown.kind !== 'landed') throw new Error('no loss heard')
  expect(thrown.at.y).toBeLessThan(-64)
})

test('R2 WHEN a missile in flight is under it THEN the canopy is lost', { tag: '@nodata' }, () => {
  for (const which of ['guided', 'homing'] as const) {
    const one = rig()
    downTo(one, 1000)
    // Right under its feet, so the next step brings it down into the box of 64
    // (exe: 0x43225C) before the missile's own flight.
    const under = { ...AT, y: one.pig.position.y + 34 }
    Object.assign(one.hand, under)
    const up =
      which === 'guided'
        ? one.engine.guided.launch(one.other, 0)
        : one.engine.homing.launch(one.other, under, 0, 4096, { x: 9000, y: 0, z: 0 })
    expect(up, which).toBe(true)
    one.engine.update(STEP_SECONDS)
    // exe: 0x47788A..0x477893, a loss of its own, before any blast.
    expect(one.heard.findIndex((event) => event.kind === 'dropCut'), which).toBeGreaterThan(-1)
    expect(one.heard.some((event) => event.kind === 'landed' && event.pig === one.pig.id), which).toBe(true)
  }
})

test('R3 WHEN it comes down on a decoy THEN it stands on it, and the hidden pig stays hidden and whole', { tag: '@nodata' }, () => {
  const one = rig({ other: AT })
  const health = one.other.health
  expect(one.engine.hides.concealNow(one.other)).toBe(true)
  // No prop near: the crate (exe: weapons/espionage.md, 0x47D450).
  expect(one.engine.hides.decoys()).toMatchObject([{ model: 'CRATE4' }])
  expect(ending(one)).toEqual({ landed: true, thrown: false })
  // exe: 0x47D31B..0x47D3A6 — its floor on the pig's, 192 tall.
  expect(one.pig.position).toEqual({ ...AT, y: -192 })
  expect(one.other.hidden).toBe(true)
  expect(one.engine.hides.decoys()).toHaveLength(1)
  expect(one.other.health).toBe(health)
})

test('R1 R2 a buried mine a pig has set off: a landing once it is seated, awake the frame before, no body in the water', { tag: '@nodata' }, () => {
  /** The middle of a tile, where its mine is born (exe: 0x437AA8). */
  const middle = { x: 768, z: 768 }
  /** Set off with the pig's feet at most `up` over it. */
  const setOff = (type: number, up: number): Rig => {
    const one = rig({ at: middle, type })
    downTo(one, up)
    expect(one.engine.mines.tread(middle.x, middle.z, TrippedBy.Pig)).toBe(true)
    return one
  }
  // exe: weapons/tripped-mine.md, 0x437F82..0x438048 — its first step meets the
  // ground, which stills it and seats it there.
  const seated = setOff(TILE_MINE, 300)
  expect(ending(seated)).toEqual({ landed: true, thrown: false })
  expect(seated.pig.position).toEqual({ ...middle, y: -64 })
  // exe: 0x4322BF — until that step it is on the awake list.
  expect(ending(setOff(TILE_MINE, 75))).toEqual({ landed: false, thrown: true })
  // exe: 0x437CCE, 0x437D57..0x437D60 — on water it is put out, and is out of
  // the physics while it sinks: the pig comes down on the water.
  const doused = setOff(TILE_MINE | TILE_WATER | 4, 150)
  expect(ending(doused)).toEqual({ landed: true, thrown: false })
  expect(doused.engine.mines.at()).toHaveLength(1)
  expect(doused.heard).toContainEqual(expect.objectContaining({ kind: 'dropLanded', wet: true }))
})
