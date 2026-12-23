// PHASE 002 (domain) — the computer's aim error. Pure, no Electron.
//
// Every number asserted here is the exe's, read in the disasm repo's
// `ai/aim-error.md`: the divisor 0x446DF0 sizes its pushes by, and the
// pushes themselves (lib/game/aimError.ts).

import { test, expect } from '@playwright/test'
import {
  aimDivisor,
  aimMapId,
  aimPushes,
  exeRange,
  isAimed,
  lightPushes,
  pushedCharge
} from '../src/lib/game/aimError'
import type { AimShot } from '../src/lib/game/aimError'
import { mapId } from '../src/lib/game/missions'
import { tierOf } from '../src/lib/game/ranks'
import { seeded } from '../src/lib/game/random'
import { SKILL } from '../src/lib/game/skills'

const GRUNT = 0
const ROAD = mapId('ROAD')
const BOOM = mapId('BOOM')

/** A grenade at close range by a GRUNT in the campaign on ROAD, unless a case
 * says otherwise. */
const shot = (over: Partial<AimShot> = {}): AimShot => ({
  skill: SKILL.GRENADE,
  rank: GRUNT,
  players: 1,
  range: 1000,
  mapId: ROAD,
  ...over
})

test('the rank tiers are the table at 0x4C2F10', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § The rank tiers, 0x4C2F10 — a GRUNT 0, each career's
  // three rungs 1..3, COMMANDO 4, the heroes 5..7.
  const tiers = Array.from({ length: 17 }, (_, rank) => tierOf(rank))
  expect(tiers).toEqual([0, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 1, 2, 3, 5, 6, 7])
})

test('an aimed weapon is skills 19..34, 39..44 and 47..49', { tag: '@nodata' }, () => {
  // exe: ai/aim-error.md § 0x446DF0, the flag a6 the callers compute at
  // 0x4454B6..0x4454E6 and 0x445836..0x44586A.
  const aimed = Array.from({ length: 67 }, (_, skill) => skill).filter(isAimed)
  expect(aimed).toEqual([
    19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 39, 40, 41, 42, 43, 44, 47, 48, 49
  ])
})

test('R1: in the campaign the divisor is 8 − tier, plus range/3072 − mapId/4, floored at 2', { tag: '@nodata' }, () => {
  // exe: 0x446E31 the tier, 0x446E53 8 − S, 0x446E66..0x446E82 the range and
  // the map id, 0x446E84 the floor of 2.
  // A GRUNT, close, on ROAD (map 0): 8 (§ What that makes the error, last paragraph).
  expect(aimDivisor(shot())).toBe(8)
  // One step down per rung: a SURGEON (class 13, tier 3) is 5, a HERO 3 (tier 5).
  expect(aimDivisor(shot({ rank: 13 }))).toBe(5)
  expect(aimDivisor(shot({ rank: 14 }))).toBe(3)
  // One step up per 3072 of range.
  expect(aimDivisor(shot({ range: 3071 }))).toBe(8)
  expect(aimDivisor(shot({ range: 3072 }))).toBe(9)
  expect(aimDivisor(shot({ range: 2 * 3072 + 5 }))).toBe(10)
  // One step down per four map ids: ESTU is map 25, so 25 >> 2 = 6 off.
  expect(aimDivisor(shot({ mapId: mapId('ESTU') }))).toBe(2)
  expect(aimDivisor(shot({ mapId: 7 }))).toBe(7)
  // …and never below 2: the top hero on ESTU still floors there.
  expect(aimDivisor(shot({ rank: 16, mapId: mapId('ESTU') }))).toBe(2)
})

test('R2: in a game of more than one side every pig aims at tier 2', { tag: '@nodata' }, () => {
  // exe: 0x446E3C..0x446E47, [0x5206F0] > 1 → S = 2, whatever the rank.
  for (const rank of [0, 3, 4, 13, 16]) {
    expect(aimDivisor(shot({ rank, players: 2, mapId: 7 }))).toBe(aimDivisor(shot({ rank: 2, mapId: 7 })))
  }
  // At short range on any map with id 24 or more it is the floor, 2
  // (§ What that makes the error in a skirmish).
  for (const map of [24, 27, 44, 52]) {
    expect(aimDivisor(shot({ players: 4, mapId: map }))).toBe(2)
  }
  // BOOM (27) lifts off the floor only past 3 × 3072 = 9216 units (same section).
  expect(aimDivisor(shot({ players: 2, mapId: BOOM, range: 9215 }))).toBe(2)
  expect(aimDivisor(shot({ players: 2, mapId: BOOM, range: 4 * 3072 }))).toBe(4)
})

test('28 MORTAR adds 5 on top of the floor: 7 in a skirmish', { tag: '@nodata' }, () => {
  // exe: 0x446E8E, skill 28 → e += 5, after the floor at 0x446E84.
  expect(aimDivisor(shot({ skill: SKILL.MORTAR, players: 2, mapId: 44 }))).toBe(7)
  expect(aimDivisor(shot({ skill: SKILL.MORTAR }))).toBe(13)
})

test('an unaimed weapon’s divisor is 8 − tier and no more', { tag: '@nodata' }, () => {
  // exe: 0x446E5E, an unaimed weapon branches off before the range, the map
  // id and the floor (to 0x447046).
  expect(aimDivisor(shot({ skill: SKILL.RIFLE, range: 20000, mapId: 52 }))).toBe(8)
  expect(aimDivisor(shot({ skill: SKILL.RIFLE, rank: 16 }))).toBe(1)
  expect(aimDivisor(shot({ skill: SKILL.RIFLE, players: 2 }))).toBe(6)
})

/** Every push a stream gives over many draws for one divisor. */
const pushesOver = (divisor: number, seed: number, draws = 4000) => {
  const roll = seeded(seed)
  return Array.from({ length: draws }, () => aimPushes(divisor, roll))
}

/** The sizes `e + step · (0..e−1)`, both signs. */
const sizes = (e: number, step: number): number[] =>
  Array.from({ length: e }, (_, k) => e + step * k).flatMap((size) => [size, -size])

test('the pushes fall in the note’s ranges for divisors 2, 7 and 8', { tag: '@nodata' }, () => {
  // exe: 0x446E97 the charge (rand % e) · 64 + e, 0x446EDD the pitch
  // e + 2 · (rand % e), 0x446F63 the bearing e + 3 · (rand % e), each signed
  // by a coin. The note's table (§ What that makes the error in a skirmish):
  // divisor 2 — charge ±2 or ±66, pitch ±2 or ±4, bearing ±2 or ±5;
  // divisor 7 (MORTAR) — charge ±(7 + 64·0..6), pitch ±(7..19), bearing ±(7..25);
  // divisor 8 (a GRUNT on ROAD) — charge ±8..±456, pitch ±8..±22, bearing ±8..±29.
  for (const e of [2, 7, 8]) {
    const seen = pushesOver(e, 0x5eed + e)
    const charges = new Set(seen.map((one) => one.charge))
    const pitches = new Set(seen.map((one) => one.pitch))
    const bearings = new Set(seen.map((one) => one.bearing))
    // Every value drawn is one the routine can make, and over this many
    // draws every one of them comes up.
    expect([...charges].sort((a, b) => a - b)).toEqual(sizes(e, 64).sort((a, b) => a - b))
    expect([...pitches].sort((a, b) => a - b)).toEqual(sizes(e, 2).sort((a, b) => a - b))
    expect([...bearings].sort((a, b) => a - b)).toEqual(sizes(e, 3).sort((a, b) => a - b))
  }
  expect(sizes(2, 64)).toEqual([2, -2, 66, -66])
  expect(Math.max(...sizes(8, 64))).toBe(456)
  expect(Math.max(...sizes(8, 2))).toBe(22)
  expect(Math.max(...sizes(8, 3))).toBe(29)
  expect(Math.max(...sizes(7, 3))).toBe(25)
})

test('R3: the same seed gives the same pushes', { tag: '@nodata' }, () => {
  // docs/facts/code-layout.md: chance comes from a seeded stream, never
  // Math.random — the same seed rolls the same battle.
  expect(pushesOver(8, 1234, 200)).toEqual(pushesOver(8, 1234, 200))
  expect(pushesOver(8, 1234, 200)).not.toEqual(pushesOver(8, 4321, 200))
})

test('a charge pushed past 0xFFF, or below 0, comes back as 0xFFF', { tag: '@nodata' }, () => {
  // exe: 0x446EC9..0x446ED4, the unsigned compare with 0xFFF: under 0 wraps
  // above it and is clamped to a full charge.
  expect(pushedCharge(2000, 66)).toBe(2066)
  expect(pushedCharge(4090, 66)).toBe(0xfff)
  expect(pushedCharge(40, -66)).toBe(0xfff)
  expect(pushedCharge(66, -66)).toBe(0)
})

test('the range counts the height as it counts the ground', { tag: '@nodata' }, () => {
  // exe: 0x446E21, the distance 0x44E850 between the two positions; heights
  // are in the map file's unit, as everything across is
  // (docs/facts/space-and-scale.md).
  expect(exeRange({ x: 0, y: 0, z: 0 }, { x: 3000, y: 0, z: 4000 })).toBe(5000)
  expect(exeRange({ x: 0, y: 0, z: 0 }, { x: 0, y: 100, z: 0 })).toBe(100)
  expect(exeRange({ x: 0, y: -300, z: 0 }, { x: 0, y: 0, z: 400 })).toBe(500)
})

test('the map id is the name table’s index, 0 for a name it lacks', { tag: '@nodata' }, () => {
  // exe: [0x520700] from the table 0x4D1990; 0x42CA87..0x42CA8C answer 0 for
  // a level the skirmish arm cannot find.
  expect(aimMapId('ESTU')).toBe(25)
  expect(aimMapId('PLAY1')).toBe(44)
  expect(aimMapId('nowhere')).toBe(0)
})

test('#859 R2: the light branch — one draw in three adds nothing, else half the divisor each way on two coins', { tag: '@nodata' }, () => {
  /** The pushes on these draws in turn, and how many were taken. */
  const on = (rank: number, divisor: number, ...rolls: number[]): { push: ReturnType<typeof lightPushes>; drawn: number } => {
    let drawn = 0
    const push = lightPushes(divisor, rank, () => rolls[drawn++])
    return { push, drawn }
  }
  const SCOUT = 8
  // exe: ai/aim-error.md, 0x44705E..0x44706F — `rand % 3` of 0 ends it, one draw.
  expect(on(GRUNT, 8, 0.33)).toEqual({ push: null, drawn: 1 })
  // exe: 0x447075..0x4470A0 the pitch, a coin of 1 adds; 0x4470A7..0x4470DA the
  // bearing, a coin of 1 adds to the word, which is a push of −4 off it.
  expect(on(GRUNT, 8, 0.34, 0.5, 0.5)).toEqual({ push: { charge: 0, pitch: 4, bearing: -4 }, drawn: 3 })
  expect(on(GRUNT, 8, 0.99, 0.49, 0.49)).toEqual({ push: { charge: 0, pitch: -4, bearing: 4 }, drawn: 3 })
  // …half truncated: a tier 3's 5 is 2.
  expect(on(3, 5, 0.99, 0.5, 0.49)).toEqual({ push: { charge: 0, pitch: 2, bearing: 2 }, drawn: 3 })
  // exe: 0x447046..0x44705C — a SCOUT's first draw is a coin.
  expect(on(SCOUT, 7, 0.49)).toEqual({ push: null, drawn: 1 })
  expect(on(SCOUT, 7, 0.5, 0.5, 0.5).push).toEqual({ charge: 0, pitch: 3, bearing: -3 })
})
