// PHASE 002 (domain) — A PIG IN THE AIR MEETS THE GROUND WITH ITS BOX'S CORNERS (#798):
// how far they lift it, what its speed is answered with, and where it is put when it
// stops. The source is `movement/pig-ground-step.md` in the disasm repo, 0x40E6D0 read
// whole. lib/game/pigGround.ts, lib/game/boxGround.ts, lib/game/locomotion.ts.

import { expect, test } from '@playwright/test'

import { TILE_WALL } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, WALL_MATERIAL, fromExeSpeed, groundMaterial } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { chargeLanding } from '../src/lib/game/falling'
import type { Pig } from '../src/lib/game/game'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { Airborne, LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { PIG_HALF } from '../src/lib/game/pigBox'
import { pigOnGround } from '../src/lib/game/pigGround'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { LANDS_AT, UPRIGHT, downTo } from './airFixture'
import { terrain } from './fixture'

const STILL = { walk: 0, turn: 0, jump: false }
const SIDE = PIG_HALF[0]
const wall = { type: TILE_WALL, slip: 0 }

const FLAT = terrain(() => 0)
/** Up along x, a half in one. */
const HILL = terrain((x) => x / 2)
/** Level up to 512, and up one in one from there. */
const FOOT = terrain((x) => Math.max(0, x - 512))

/** How far a frame that begins at `speed` moves a body (0x410DF3). */
const moved = (speed: number): number => (speed * 127) / 128

/** A pig in the air over `query`, its feet `over` the ground under its centre, going
 * `across` and `down` units a frame. */
const inTheAir = (query: TerrainQuery, x: number, over: number, down: number, more: Partial<Airborne> = {}): LocomotionState => {
  const pig = createLocomotion(query, x, 0, 0)
  pig.y -= over
  pig.airborne = { vx: 0, vy: fromExeSpeed(down), vz: 0, bouncing: true, pushIn: null, ...more }
  return pig
}

const frame = (pig: LocomotionState, query: TerrainQuery, on: Obstruction = NO_OBSTACLES): void =>
  updateLocomotion(pig, query, STILL, FRAME_SECONDS, on, UPRIGHT)

const over = (pig: LocomotionState, query: TerrainQuery): number => query.height(pig.x, pig.z) - pig.y

test('R1: sunk 2 or more it is lifted by the depth less 1, sunk less it is let be', { tag: '@nodata' }, () => {
  // exe: 0x40E875..0x40E88C — a depth, made whole, over 1.
  for (const [sunk, left] of [
    [0.5, 0.5],
    [1.9, 1.9],
    [2, 1],
    [10.4, 1.4],
    [60.75, 1.75]
  ]) {
    const pig = inTheAir(FLAT, 0, moved(100) - sunk, 100, { hurled: true })
    frame(pig, FLAT)
    expect(pig.impact, `${sunk} under is a contact`).not.toBeNull()
    expect(-over(pig, FLAT), `${sunk} under`).toBeCloseTo(left, 6)
  }
  const clear = inTheAir(FLAT, 0, moved(100) + 1.5, 100, { hurled: true })
  frame(clear, FLAT)
  expect(clear.impact, 'in the clear').toBeNull()
})

test('R1: on a hillside the corner up the hill meets it, the feet still over the ground', { tag: '@nodata' }, () => {
  // exe: 0x40E80C — each corner against the ground under itself: 80 up the hill it is 40
  // higher. The feet come to 38 over the ground, that corner 2 under it.
  const pig = inTheAir(HILL, 0, 38 + moved(100), 100, { hurled: true })
  frame(pig, HILL)
  expect(pig.impact).not.toBeNull()
  expect(over(pig, HILL)).toBeCloseTo(39, 6)
})

test('R1: a pig on its way up touches it too', { tag: '@nodata' }, () => {
  // exe: 0x4076C5..0x40787C — the contact asks nothing of the way the body goes; only the
  // response does (0x41211D). Up 40.5 a frame off a hill of one in one, its corner is 39.5
  // under, and FLYING answers any contact (0x47724B).
  const steep = terrain((x) => x)
  const pig = inTheAir(steep, 0, 0, -40.5 / moved(1), { hurled: true })
  frame(pig, steep)
  expect(pig.impact).not.toBeNull()
  expect(over(pig, steep)).toBeCloseTo(40.5 + 38, 6)
})

test('R2: the ground’s normal is taken at the mean of the corners still under once it is lifted', { tag: '@nodata' }, () => {
  // At 480 the fore corners are 48 up the slope and the hind ones on the flat. Sunk 60 all
  // four are under; lifted by 107, the fore two alone (0x40E88C, 0x40E8C7..0x40E91E): the
  // mean is at 560, and the slope's normal is its (0x40E936), not the flat's.
  const met = pigOnGround(FOOT, { x: 480, y: 60, z: 0 }, (x, z) => FOOT.height(x, z))
  if (met === null) throw new Error('it is under the ground')
  expect(met.lift).toBe(107)
  expect(met.normal.x).toBeCloseTo(-Math.SQRT1_2, 9)
  expect(met.normal.y).toBeCloseTo(-Math.SQRT1_2, 9)
  // …and a pig that comes straight down there is thrown back down the slope.
  const pig = inTheAir(FOOT, 480, moved(100), 100, { hurled: true })
  frame(pig, FOOT)
  expect(pig.airborne?.vx).toBeLessThan(-fromExeSpeed(20))
})

test('R2: …and the tile’s pair, while the landing is judged by the tile under its centre', { tag: '@nodata' }, () => {
  // exe: 0x40E986 — the pair at the mean; 0x476D62, 0x47103C — `IsBlocked` at the body's
  // own x and z.
  const ground = (x: number, z: number): number => -Math.max(0, x - 512) + 0 * z
  const walled = terrain((x) => Math.max(0, x - 512), (x) => (x >= 512 ? wall : {}))
  const free = terrain((x) => Math.max(0, x - 512), (x) => (x >= 512 ? {} : wall))
  expect(pigOnGround(walled, { x: 480, y: 0, z: 0 }, ground)?.material).toEqual(WALL_MATERIAL)
  expect(pigOnGround(free, { x: 480, y: 0, z: 0 }, ground)?.material).toEqual(groundMaterial(0, false))
  // Under 50 a frame a wall throws it out (0x471045), its corners' tile or not.
  const down = downTo(40)
  const corners = inTheAir(walled, 480, moved(down) + 20, down, { hurled: true })
  frame(corners, walled)
  expect(corners.impact).not.toBeNull()
  expect(corners.airborne?.ejected ?? false).toBe(false)
  const centre = inTheAir(free, 480, moved(down) + 20, down, { hurled: true })
  frame(centre, free)
  expect(centre.airborne?.ejected).toBe(true)
})

for (const [name, down, more] of [
  // exe: 0x4709BF, 0x4709DA.
  ['a plain fall', 100, { counted: LANDS_AT }],
  // exe: 0x4715A0..0x4715BB, under 25 (0x4711D8).
  ['a thrown pig', downTo(20), { hurled: true }]
] as const) {
  test(`R3: ${name} that stops on a hillside is put on the ground under its centre`, { tag: '@nodata' }, () => {
    const pig = inTheAir(HILL, 0, 30 + moved(down), down, more)
    frame(pig, HILL)
    expect(pig.airborne, 'it stopped').toBeNull()
    expect(over(pig, HILL)).toBeCloseTo(0, 9)
  })
}

test('a plain fall is not landed by the ground till its count is over 2, but lifted and turned by it', { tag: '@nodata' }, () => {
  // exe: 0x4770DD..0x4770E4 — with `[pig+0x20C]` at 2 or less the callback leaves; the lift
  // and the response have run by then (0x4168B6, 0x4A8955).
  const pig = inTheAir(HILL, 0, 0, 10, { bouncing: false, counted: 1 })
  for (const counted of [2, 3]) {
    frame(pig, HILL)
    expect(pig.airborne?.counted).toBe(counted)
    expect(pig.impact, 'no landing').toBeNull()
    expect(over(pig, HILL)).toBeGreaterThan(20)
    expect(pig.airborne?.vx, 'off the slope').toBeLessThan(0)
  }
  frame(pig, HILL)
  expect(pig.airborne).toBeNull()
  expect(over(pig, HILL)).toBeCloseTo(0, 9)
})

test('a jump up a hillside still goes', { tag: '@nodata' }, () => {
  // A standing jump at a hill of a half in one: its corner is in the hill from the first
  // frame, and it is off the ground for the frames that do not land it.
  const pig = createLocomotion(HILL, 0, 0, Math.PI / 2)
  updateLocomotion(pig, HILL, { ...STILL, jump: true }, STEP_SECONDS)
  for (let i = 0; pig.airborne === null && i < 120; i++) updateLocomotion(pig, HILL, STILL, STEP_SECONDS)
  let most = 0
  for (let i = 0; pig.airborne !== null && i < 120; i++) {
    updateLocomotion(pig, HILL, STILL, STEP_SECONDS)
    most = Math.max(most, over(pig, HILL))
  }
  expect(pig.airborne).toBeNull()
  expect(most).toBeGreaterThan(100)
  expect(pig.x, 'and up the hill').toBeGreaterThan(48)
})

// ——— an object's top and the ground in one frame ———

/** A bank, level from 512 on, and one in one down into a gorge before it. */
const bank = (tile: object = {}): TerrainQuery => terrain((x) => Math.min(0, x - 512), () => tile)
/** A deck flush with the bank, and a pig's box in something of it while its feet are under
 * `clearAt`. */
const deckOf = (clearAt: number, normal = { x: 0, y: -1, z: 0 }): Obstruction => ({
  ...NO_OBSTACLES,
  standOn: (_x, _z, footY) => (footY <= 0 ? 0 : null),
  blocks: (_x, _z, footY) => footY > clearAt,
  roof: (_x, _z, footY) => (footY <= 0 ? { top: 0, normal, building: false } : null)
})
const DECK = deckOf(0)
/** Its centre over the gorge, 52 short of the bank, its fore corners over the bank. */
const SHORT = 460

/** Down on the deck's end, `down` a frame. */
const onDeckEnd = (down: number, more: Partial<Airborne>, tile?: object, deck = DECK): LocomotionState => {
  const query = bank(tile)
  const pig = inTheAir(query, SHORT, 512 - SHORT + moved(down) - 1.5, down, more)
  frame(pig, query, deck)
  return pig
}

test('on a deck and on the bank at once the ground is answered first: it stops under the deck', { tag: '@nodata' }, () => {
  // exe: 0x4076C5, 0x409D24..0x409D37 — the landscape's contact is the last queued and the
  // first delivered; `Pig::Land` puts it at `GetGroundY` (0x4709BF), and lands it once.
  for (const more of [{ counted: LANDS_AT }, { hurled: true }]) {
    const pig = onDeckEnd(downTo(20), more)
    expect(pig.airborne).toBeNull()
    expect(pig.y).toBeCloseTo(512 - SHORT, 9)
    expect(pig.impact?.onObject).toBe(false)
  }
  // Clear of the bank the deck holds it.
  const query = bank()
  const pig = inTheAir(query, 256, 256 + moved(100) - 1.5, 100, { counted: LANDS_AT })
  frame(pig, query, DECK)
  expect(pig.y).toBe(0)
  expect(pig.impact?.onObject).toBe(true)
})

test('…but where the ground throws it out, the deck stops it under 25', { tag: '@nodata' }, () => {
  // exe: 0x47104D, 0x471247 — on a wall tile the ground's call leaves it FLYING; then the
  // object's (0x4777E2) settles it, whatever the tile (0x4711DE → 0x47123A).
  const slow = onDeckEnd(downTo(20), { hurled: true }, wall)
  expect(slow.airborne).toBeNull()
  // exe: 0x4715C2, 0x479A57 — `OnHit` has cleared the landscape's mark (0x47739D), so the
  // settle lifts it clear by a step of 32 from where it is, 1.5 under.
  expect(slow.y).toBeCloseTo(1.5 - 32, 6)
  const fast = onDeckEnd(downTo(40), { hurled: true }, wall)
  expect(fast.airborne?.ejected).toBe(true)
})

test('…a face that does not look up stops nobody', { tag: '@nodata' }, () => {
  // exe: 0x477783, 0x479B04..0x479B1A — under 0.65 the handler is not asked, but the
  // charge, the spin and the pair have been.
  const steep = { x: -0.8, y: -0.6, z: 0 }
  const pig = onDeckEnd(downTo(20), { hurled: true }, wall, deckOf(0, steep))
  expect(pig.airborne?.ejected).toBe(true)
  expect(pig.topImpact).not.toBeNull()
})

test('a plain fall just off lands on the deck, not under it, and is lifted clear of both', { tag: '@nodata' }, () => {
  // exe: 0x4770E4 — at a count of 2 or less the ground's call leaves it in the air; the
  // object's (0x4775A6) lands it, and `Pig::Land` with the landscape's mark clear lifts it
  // (0x4709E1, 0x4798B0): 32 at a time, up to 128.
  const land = (clearAt: number, counted = 1): LocomotionState =>
    onDeckEnd(downTo(20), { bouncing: false, counted }, {}, deckOf(clearAt))
  for (const [clearAt, up] of [
    // In the ground alone, and that counts (0x4076C5, 0x407856).
    [1000, 32],
    [0, 32],
    [-40, 64],
    [-1000, 128]
  ]) {
    const pig = land(clearAt)
    expect(pig.airborne).toBeNull()
    expect(pig.impact?.onObject).toBe(true)
    expect(pig.y, `in it up to ${clearAt}`).toBeCloseTo(1.5 - up, 6)
  }
  // …and the next step, which stands it on what is under it, finds the deck.
  const pig = land(0)
  frame(pig, bank(), DECK)
  expect(pig.y).toBe(0)
  // From 3 on the ground lands it, under the deck.
  expect(land(0, 3).y).toBeCloseTo(512 - SHORT, 9)
})

test('the deck charges a thrown pig as well as the ground: damage over 250, the fatigue over 70', { tag: '@nodata' }, () => {
  // exe: 0x477282 and 0x477713 — 508/128 over 200, then 635/128 over 250; 0x471325 — 60
  // on the fatigue, by each call of the handler. 0x4776EA — a grazing one costs
  // nothing on the deck; the ground's own exemption is #1019.
  const charged = (down: number, across = 0, more: Partial<Airborne> = { hurled: true }): [number, number, string[]] => {
    const pig = { id: 1, health: 75, exertion: 0, position: { x: 0, y: 0, z: 0 }, body: NO_BODY } as unknown as Pig
    const heard: string[] = []
    const flight = onDeckEnd(down, { ...more, vz: fromExeSpeed(across) }, wall)
    chargeLanding(pig, flight, false, (event) => void heard.push(event.kind))
    expect(flight.topImpact, 'read once').toBeNull()
    return [75 - pig.health, pig.exertion, heard.filter((kind) => kind === 'thudded')]
  }
  expect(charged(downTo(60))).toEqual([0, 0, ['thudded']])
  expect(charged(downTo(80))).toEqual([0, 120, ['thudded']])
  expect(charged(downTo(230))).toEqual([508 / 128, 120, ['thudded']])
  expect(charged(downTo(260))).toEqual([(508 + 635) / 128, 120, ['thudded']])
  expect(charged(downTo(200), 260)[0]).toBe(508 / 128)
  // `Pig::Land` charges nobody (0x470910).
  expect(charged(downTo(260), 0, { bouncing: false, counted: LANDS_AT })).toEqual([0, 0, []])
})

// ——— the walk's end ———

test('R4: the first corner off the map ends the walk: none after it is asked', { tag: '@nodata' }, () => {
  // exe: movement/pig-ground-step.md § The corner walk's end, 0x40E7AA to 0x40E85D past
  // 0x40E85A — its script's three, the box 50 deep on flat ground.
  const at = (x: number, asked: number[] = []) =>
    pigOnGround(FLAT, { x, y: 50, z: 0 }, (cornerX) => {
      asked.push(cornerX)
      return 0
    })
  expect(at(-16300)?.lift).toBe(49)
  // Corner 0 is out, at −16430.
  const asked: number[] = []
  expect(at(-16350, asked)).toBeNull()
  expect(asked).toEqual([])
  // Two are in before corner 2, at +16430: each asked twice, the lift between.
  const two: number[] = []
  expect(at(16350, two)?.lift).toBe(49)
  expect(two).toEqual([16270, 16270, 16270, 16270])
  // exe: 0x40E7AA — −16384 is in and 16384 is out.
  const all: number[] = []
  expect(at(-16384 + SIDE, all)?.lift).toBe(49)
  expect(all).toHaveLength(16)
  const hind: number[] = []
  expect(at(16384 - SIDE, hind)?.lift).toBe(49)
  expect(hind).toHaveLength(4)
})
