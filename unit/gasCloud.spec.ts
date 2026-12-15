// A GAS CLOUD ON SCREEN (#652): effects 0x5D (FREEZE), 0x5E (POISON) and 0x5F
// (MADNESS), five puffs at birth and one more a step, each shivering in place,
// swelling and fading away. Pure, no Electron.
//
// The reading is `effects/gas-cloud.md` in the disasm repo; its tables are worked
// out by `effects/gas-cloud.py` beside it. The canvas is
// e2e/002/gas-cloud.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import {
  FREEZE_GAS_EFFECT,
  GAS_EFFECT,
  MADNESS_GAS_EFFECT,
  advanceEffect,
  beginEffect,
  spent
} from '../src/lib/game/effects'
import type { Effect } from '../src/lib/game/effects'
import { GasCloud } from '../src/lib/game/gasCloud'
import type { Mote } from '../src/lib/game/motes'
import { seeded } from '../src/lib/game/random'
import { gasSprite } from '../src/renderer/src/three/gasSprite'

const AT = { x: 100, y: -300, z: 50 }

/** `rand() % 1024 · 40 >> 9 − 40` at a draw of exactly half is no nudge. */
const STILL = (): number => 0.5

const CLOUDS = [FREEZE_GAS_EFFECT, GAS_EFFECT, MADNESS_GAS_EFFECT]

const puffs = (effect: Effect): Mote[] => {
  if (effect.gas === null) throw new Error('the effect has no gas puffs')
  return effect.gas.motes
}

const place = (one: Mote): [number, number, number] => [one.x, one.y, one.z]

test('R1 five puffs where the cloud is made, then one more a step while its tick is under 20', { tag: '@nodata' }, () => {
  for (const kind of CLOUDS) {
    const cloud = beginEffect(kind, AT)
    // exe: effects/gas-cloud.md § Init, 0x489098 — FIVE on the birth point.
    expect(puffs(cloud).map(place)).toEqual(Array.from({ length: 5 }, () => [AT.x, AT.y, AT.z]))
    const laid = new Set(puffs(cloud))
    for (let tick = 1; tick <= 31; tick++) {
      const before = laid.size
      advanceEffect(cloud, FRAME_SECONDS, STILL)
      for (const one of puffs(cloud)) laid.add(one)
      // exe: § Update, 0x48B392 — one more while [+0x9C] < 20, so ticks 1..19.
      expect(laid.size - before, `laid at tick ${tick}`).toBe(tick < 20 ? 1 : 0)
    }
    // exe: § Update — "With Init's five that is 24 in all".
    expect(laid.size).toBe(24)
  }
})

test('R2 a puff shivers by −40..+39 a step on every axis, and goes nowhere else', { tag: '@nodata' }, () => {
  // exe: § How a puff moves, 0x48A6D6..0x48A735 — `rand() % 1024 · 40 >> 9 − 40`
  // on x, y and z alike; the world's height unit is the map file's own
  // (terrain/height.md), so the vertical is not halved. The game's y is down.
  const low = beginEffect(GAS_EFFECT, AT)
  advanceEffect(low, FRAME_SECONDS, () => 0)
  for (const one of puffs(low)) expect(place(one)).toEqual([AT.x - 40, AT.y + 40, AT.z - 40])
  const high = beginEffect(GAS_EFFECT, AT)
  advanceEffect(high, FRAME_SECONDS, () => 0.99999)
  for (const one of puffs(high)) expect(place(one)).toEqual([AT.x + 39, AT.y - 39, AT.z + 39])
  // exe: 0x48A739, 0x48A74B..0x48A774 — no gravity and no velocity: with no nudge
  // every puff stays on the birth point for the cloud's whole life.
  const cloud = beginEffect(GAS_EFFECT, AT)
  while (!spent(cloud)) {
    for (const one of puffs(cloud)) expect(place(one)).toEqual([AT.x, AT.y, AT.z])
    advanceEffect(cloud, FRAME_SECONDS, STILL)
  }
})

test("R2 the shiver takes three draws of the battle's stream a puff a step, and the cloud no others", { tag: '@nodata' }, () => {
  // exe: § How a puff moves — one `rand()` an axis, in all of a puff's 13 passes,
  // the one that retires it included; the setter's arm 0x48706D rolls nothing.
  let draws = 0
  const cloud = beginEffect(GAS_EFFECT, AT)
  while (!spent(cloud)) {
    advanceEffect(cloud, FRAME_SECONDS, () => {
      draws++
      return 0.5
    })
  }
  expect(draws).toBe(24 * 13 * 3)
})

test("R3 R4 a puff's width and colour at every age the note tabulates", { tag: '@nodata' }, () => {
  // exe: § How a puff looks, the table out of gas-cloud.py: width 12.5·(40 + age)
  // at 640x480 (0x4870E1, 0x4870DF, 0x489CCB..0x489D16), a channel
  // `c·(15·(100 − age) >> 4) >> 4` of 255 (0x4870B1, 0x489CD7..0x489D90).
  const table: [number, number, number[], number[], number[]][] = [
    // age, width, freeze, poison, madness
    [0, 500, [0, 87, 116], [11, 127, 0], [127, 17, 0]],
    [8, 600, [0, 80, 107], [10, 118, 0], [118, 16, 0]],
    [24, 800, [0, 66, 88], [8, 97, 0], [97, 13, 0]],
    [48, 1100, [0, 45, 60], [6, 66, 0], [66, 9, 0]],
    [72, 1400, [0, 24, 32], [3, 35, 0], [35, 4, 0]],
    [96, 1700, [0, 2, 3], [0, 4, 0], [4, 0, 0]]
  ]
  CLOUDS.forEach((kind, n) => {
    const cloud = beginEffect(kind, AT)
    const [first] = puffs(cloud)
    const shown = new Map<number, ReturnType<typeof gasSprite>>()
    const ages: number[] = []
    shown.set(first.age, gasSprite(first, 480))
    while (puffs(cloud).includes(first)) {
      advanceEffect(cloud, FRAME_SECONDS, STILL)
      if (!puffs(cloud).includes(first)) break
      ages.push(first.age)
      shown.set(first.age, gasSprite(first, 480))
    }
    // exe: § How a puff moves — drawn at 8, 16, … 96, TWELVE pictures (0x4870DD).
    expect(ages).toEqual([8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96])
    for (const [age, width, ...colours] of table) {
      const one = shown.get(age)
      if (one === undefined) throw new Error(`no puff drawn at age ${age}`)
      expect(one.width, `age ${age}`).toBe(width)
      expect(one.colour.map((c) => Math.round(c * 255)), `age ${age}`).toEqual(colours[n])
      // exe: flags 0x5A (0x489D9D): added, so the fade is the colour's alone.
      expect(one.opacity).toBe(1)
    }
  })
})

test('R3 on a taller screen a puff is smaller in the world, by 480 over its height', { tag: '@nodata' }, () => {
  // exe: effects/particle-sprite.md § The size — `(a1·10 + a2·age/10) × 6000 / H`
  // (0x1000F1B4..0x1000F1CB): "At 800x600 it is 480/600 of that, and at 1024x768
  // 480/768 of it".
  const [born] = puffs(beginEffect(GAS_EFFECT, AT))
  expect(gasSprite(born, 480).width).toBe(500)
  expect(gasSprite(born, 600).width).toBeCloseTo(400, 9)
  expect(gasSprite(born, 768).width).toBeCloseTo(312.5, 9)
})

test('R4 a cloud is drawn in 30 pictures and gone in its 31st step', { tag: '@nodata' }, () => {
  // exe: § One cloud, picture by picture — puffs alive after each update, and the
  // summed green of the poison's.
  const cloud = beginEffect(GAS_EFFECT, AT)
  const alive: number[] = []
  const green: number[] = []
  while (!spent(cloud)) {
    advanceEffect(cloud, FRAME_SECONDS, STILL)
    alive.push(puffs(cloud).length)
    green.push(puffs(cloud).reduce((sum, one) => sum + Math.round(gasSprite(one, 480).colour[1] * 255), 0))
  }
  expect(alive).toEqual([
    ...[6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
    ...[12, 12, 12, 12, 12, 12, 12],
    ...[11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    0
  ])
  expect(alive).toHaveLength(31)
  expect([green[0], green[1], green[6], green[11]]).toEqual([708, 760, 887, 750])
  expect(green.slice(12, 19)).toEqual([730, 730, 730, 730, 730, 730, 730])
  expect([green[19], green[29], green[30]]).toEqual([612, 4, 0])
})

test("R1 a stream's first cloud is seen before its first step, the next ones after theirs", { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(3))
  const alive = (): number[] => field.all().map((one) => puffs(one).length)
  // exe: § Its first picture — the canister last on the object list: Init's five
  // unstepped, age 0.
  field.gas(AT, GasCloud.Poison)
  expect(alive()).toEqual([5])
  expect(puffs(field.all()[0]).every((one) => one.age === 0)).toBe(true)
  for (let step = 0; step < 5; step++) field.update(FRAME_SECONDS)
  // …and with the cloud before it still alive the walk goes on to the newborn:
  // stepped in its birth step, six puffs at age 8.
  field.gas(AT, GasCloud.Poison)
  expect(alive()).toEqual([10, 6])
  expect(puffs(field.all()[1]).every((one) => one.age === 8)).toBe(true)
  // Thirty pictures of it, the one just taken the first.
  let pictures = 0
  while (field.busy()) {
    pictures++
    field.update(FRAME_SECONDS)
  }
  expect(pictures).toBe(30)
})

test('R4 each gas lets its own effect go, and nothing but puffs', { tag: '@nodata' }, () => {
  // exe: § Particle type 0x20, the table 0x487077..0x4870D2 — 0x5D lays type 0x1F,
  // 0x5E type 0x20, 0x5F type 0x21. § Init — no row (0x4881DC), no cloud records
  // and no ring.
  for (const [cloud, type, colour] of [
    [GasCloud.Freeze, 0x1f, [0, 15, 20]],
    [GasCloud.Poison, 0x20, [2, 22, 0]],
    [GasCloud.Madness, 0x21, [22, 3, 0]]
  ] as const) {
    const field = createEffectField(() => 0)
    field.gas(AT, cloud)
    for (let step = 0; step < 10; step++) {
      field.update(FRAME_SECONDS)
      expect([field.rings(), field.smoke(), field.fire()]).toEqual([0, 0, 0])
    }
    for (const one of puffs(field.all()[0])) expect(one.kind).toMatchObject({ type, colour })
  }
})
