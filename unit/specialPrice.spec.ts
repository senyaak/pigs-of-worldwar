// PHASE 002 (domain) — the price of the special kit, the scorer's kind 0x2000
// (lib/game/specialPrice.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-kind-2000.md` (the
// switch 0x4436EC..0x443E17) that adds it; the spot search of 50 and 57
// against `ai/targeting-arm.md` § The spot of 50 and 57 (0x443923..0x443DA6).

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import type { CrateSpot } from '../src/lib/game/lister'
import { CHARGE_PROBE, chargeDamage, isCharge, priceCharge, priceSpecial, spotRange } from '../src/lib/game/specialPrice'
import type { GunSpot, SpecialAsk, SpecialPrice } from '../src/lib/game/specialPrice'
import { SKILL } from '../src/lib/game/skills'
import { fieldPig } from './scorerPig'

const HOMING = 34
const MINE = 35
const AP_MINE = 36
const SUPER_TNT = 38
const { TNT, JETPACK, SUICIDE, SPECIAL_OPS, AIR_STRIKE, CLUSTER_AIR_STRIKE, RIFLE } = SKILL

// The building kinds, lib/game/buildings.ts `BUILDING_NAMES` from 1.
const BIG_GUN = 1
const PILLBOX = 4

/** The pig: a GRUNT of 50 points at the origin, side 1. */
const ME = (over: Partial<FieldPig> = {}): FieldPig => fieldPig({ id: 1, side: 1, ...over })

/** The target: an enemy GRUNT 512 off along z unless told. */
const TARGET = (over: Partial<FieldPig> = {}): FieldPig => fieldPig({ id: 2, side: 2, z: 512, ...over })

/** A `rand()` that answers the given draws in turn, and counts them. */
const draws = (...answers: number[]): { rand: () => number; drawn: () => number } => {
  let next = 0
  return {
    rand: () => {
      if (next >= answers.length) throw new Error('drew more than the spec gave')
      return answers[next++]
    },
    drawn: () => next
  }
}

const crate = (z: number, skill: number | null): CrateSpot => ({ x: 0, y: 0, z, skill })

const gun = (z: number, over: Partial<GunSpot> = {}): GunSpot => ({
  x: 0,
  y: 0,
  z,
  kind: BIG_GUN,
  health: 25600,
  room: 1,
  aboard: 0,
  ...over
})

/** The ask: on a plain map, round 1, the campaign, nothing picked up, the
 * whole turn left, the field the pig and its target. */
const ask = (over: Partial<SpecialAsk> & Pick<SpecialAsk, 'skill'>): SpecialAsk => {
  const me = over.me ?? ME()
  const target = over.target ?? TARGET()
  return {
    me,
    target,
    field: [me, target],
    round: 1,
    players: 1,
    picked: null,
    centre: false,
    secondLap: false,
    airCalled: false,
    timeLeft: 60,
    flown: false,
    crates: [],
    buildings: [],
    rand: draws().rand,
    ...over
  }
}

const price = (over: Partial<SpecialAsk> & Pick<SpecialAsk, 'skill'>): number => priceSpecial(ask(over)).price
const spot = (over: Partial<SpecialAsk> & Pick<SpecialAsk, 'skill'>): SpecialPrice => priceSpecial(ask(over))

/** A target no charge kills: 250 points, above 38's 200. */
const TOUGH = (z: number, over: Partial<FieldPig> = {}): FieldPig => TARGET({ z, health: 250, ...over })

test('R1: each charge is priced by its own row’s damage', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md, 0x44372A..0x443747 — the damage of each row:
  // 35 MINE 2560, 36 AP MINE 3200, 37 TNT 6400, 38 25600.
  expect([MINE, AP_MINE, TNT, SUPER_TNT].map(chargeDamage)).toEqual([2560, 3200, 6400, 25600])
})

test('R1: a charge is dmg/4 + 50 × (class + 20) − 15 per 512', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 1, 0x4437A3..0x4437DA — at class 0 on
  // a plain map, no kill: 1625, 1785, 2585, 7385 at d = 512 and 1160, 1320,
  // 2120, 6920 at 16384 (ai/scorer-kind-2000.py).
  const at = (z: number): number[] => [MINE, AP_MINE, TNT, SUPER_TNT].map((skill) => price({ skill, target: TOUGH(z) }))
  expect(at(512)).toEqual([1625, 1785, 2585, 7385])
  expect(at(16384)).toEqual([1160, 1320, 2120, 6920])
  // exe: 0x4437A3..0x4437B6 — the division truncated: 511 is no whole 512.
  expect(price({ skill: MINE, target: TOUGH(511) })).toBe(640 + 1000)
})

test('R1: a kill adds 1500; a hero is 700 to 800 more than a GRUNT', { tag: '@nodata' }, () => {
  // exe: 0x443798..0x44379D — +1500 when the target's raw health is at most
  // the damage: a GRUNT at its full 50 points (6400) is killed by 37 TNT.
  expect(price({ skill: TNT })).toBe(2585 + 1500)
  expect(price({ skill: MINE, target: TARGET({ health: 20 }) })).toBe(1625 + 1500)
  expect(price({ skill: MINE, target: TARGET({ health: 20 + 1 / 128 }) })).toBe(1625)
  // exe: 0x4437C3..0x4437D7 — 50 × (the raw class number + 20), not the tier.
  expect(price({ skill: MINE, target: TOUGH(512, { rank: 14 }) }) - price({ skill: MINE, target: TOUGH(512) })).toBe(700)
  expect(price({ skill: MINE, target: TOUGH(512, { rank: 16 }) }) - price({ skill: MINE, target: TOUGH(512) })).toBe(800)
  // ai/scorer-kind-2000.md § What the player sees — skill 38 about 8900: its
  // 200 points kill any pig at its starting health.
  expect(price({ skill: SUPER_TNT })).toBe(6400 + 1000 + 1500 - 15)
})

test('R1: on the 20 maps whose centre tile the probe finds, every charge is 7500 more', { tag: '@nodata' }, () => {
  // exe: 0x443769..0x44378E — 1500 × (5 − step), the probe finding tile (32,
  // 32) at step 0; an exe defect (docs/facts/exe-fixes.md).
  expect(CHARGE_PROBE).toBe(7500)
  for (const skill of [MINE, AP_MINE, TNT, SUPER_TNT]) {
    expect(price({ skill, target: TOUGH(4096), centre: true }) - price({ skill, target: TOUGH(4096) })).toBe(7500)
  }
})

test('R2: 34 HOMING is 7500 at a lone enemy, ±8500 for each pig beside it', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 0, 0x443DA8..0x443DE5 — 0x447640 keeps
  // ±1000 for each pig within 1536 of the target and answers n = 1 + E − F;
  // the case adds 7500 × n: 7500 + 8500 × (E − F).
  const me = ME({ z: -8000 })
  const target = TARGET()
  expect(price({ skill: HOMING, me, target, field: [me, target] })).toBe(7500)
  const enemy = fieldPig({ id: 3, side: 2, z: 1024 })
  expect(price({ skill: HOMING, me, target, field: [me, target, enemy] })).toBe(16000)
  const friend = fieldPig({ id: 4, side: 1, z: 1024 })
  expect(price({ skill: HOMING, me, target, field: [me, target, enemy, friend] })).toBe(7500)
  expect(price({ skill: HOMING, me, target, field: [me, target, friend] })).toBe(-1000)
  // exe: 0x447744 — 1536 or farther is not counted.
  const far = fieldPig({ id: 3, side: 2, z: 512 + 1536 })
  expect(price({ skill: HOMING, me, target, field: [me, target, far] })).toBe(7500)
})

test('R2: next to its target with no other enemy, 34 is not kept', { tag: '@nodata' }, () => {
  // exe: 0x447640 does not skip the acting pig: within 1536 of its target it
  // counts as a friend, n = 0, −1000.
  expect(price({ skill: HOMING })).toBe(-1000)
  const enemy = fieldPig({ id: 3, side: 2, z: 1024 })
  const me = ME()
  const target = TARGET()
  expect(price({ skill: HOMING, me, target, field: [me, target, enemy] })).toBe(7500)
})

test('R3: 58 and 59 are 5000 and 5500 for each pig of the count at a group', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Cases 5 and 6, 0x44388B, 0x4438F7 — 5000 × n
  // (5500 × n for 59), n = 1 + E − F round the target, from round 1.
  const me = ME({ z: -8000 })
  const target = TARGET()
  const enemy = fieldPig({ id: 3, side: 2, z: 1024 })
  const group = [me, target, enemy]
  expect(price({ skill: AIR_STRIKE, me, target, field: group })).toBe(10000)
  expect(price({ skill: CLUSTER_AIR_STRIKE, me, target, field: group })).toBe(11000)
  const third = fieldPig({ id: 5, side: 2, z: 0 })
  expect(price({ skill: AIR_STRIKE, me, target, field: [...group, third] })).toBe(15000)
  // …less as much for each own pig there.
  const friend = fieldPig({ id: 4, side: 1, z: 1024 })
  expect(price({ skill: AIR_STRIKE, me, target, field: [...group, friend], round: 21 })).toBe(5000)
})

test('R3: at a lone target held back until round 21 (25 for 59) unless a gate is open', { tag: '@nodata' }, () => {
  // exe: 0x44385F..0x443885, 0x4438CB..0x4438F1 — n ≤ 1 with [ai+0x509]
  // clear, [game+0x410] ≤ 20 (24) and [game+0x536] clear: no price.
  const me = ME({ z: -8000 })
  const target = TARGET()
  const alone = { me, target, field: [me, target] }
  expect(price({ skill: AIR_STRIKE, ...alone, round: 20 })).toBe(0)
  expect(price({ skill: AIR_STRIKE, ...alone, round: 21 })).toBe(5000)
  expect(price({ skill: CLUSTER_AIR_STRIKE, ...alone, round: 24 })).toBe(0)
  expect(price({ skill: CLUSTER_AIR_STRIKE, ...alone, round: 25 })).toBe(5500)
  // The campaign's second lap, [ai+0x509] (0x443864).
  expect(price({ skill: AIR_STRIKE, ...alone, secondLap: true })).toBe(5000)
  // [game+0x536]: anyone called one this battle (0x494208), or the skip-turn
  // ladder gave the crate of five (0x4972F9).
  expect(price({ skill: CLUSTER_AIR_STRIKE, ...alone, airCalled: true })).toBe(5500)
  // Once a gate is open, a friend beside the lone target makes n = 0: 0.
  const friend = fieldPig({ id: 4, side: 1, z: 1024 })
  expect(price({ skill: AIR_STRIKE, me, target, field: [me, target, friend], round: 30 })).toBe(0)
})

test('R4: 51 SUICIDE only from a pig under 20 points', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 3, 0x4437E3..0x443833 — the pig's
  // points [esp+0x38] at 20 or more: nothing.
  const weakTarget = TARGET({ health: 10 })
  expect(price({ skill: SUICIDE, me: ME({ health: 20 }), target: weakTarget })).toBe(0)
  expect(price({ skill: SUICIDE, me: ME({ health: 19.99 }), target: weakTarget })).toBe(250)
})

test('R4: 500 with another enemy near the target, 250 at a target under 50 points', { tag: '@nodata' }, () => {
  // exe: 0x443805..0x44380E — n > 1: +500.
  const me = ME({ health: 10, z: -8000 })
  const target = TARGET()
  const enemy = fieldPig({ id: 3, side: 2, z: 1024 })
  expect(price({ skill: SUICIDE, me, target, field: [me, target, enemy] })).toBe(500)
  // exe: 0x443818..0x44382E — else the target's raw health & ~0x7F under
  // 0x1900 (50 points): +250; otherwise 0.
  expect(price({ skill: SUICIDE, me, target: TARGET({ health: 49.99 }), field: [me, TARGET({ health: 49.99 })] })).toBe(250)
  expect(price({ skill: SUICIDE, me, target, field: [me, target] })).toBe(0)
})

test('R5: 50 and 57 are not priced with 10 s or less of the turn left, after a flight, or 57 up to round 20', { tag: '@nodata' }, () => {
  const buildings = [gun(8192)]
  // exe: 0x443916 — 57 at round 20 or less: nothing.
  expect(price({ skill: SPECIAL_OPS, round: 20, buildings })).toBe(0)
  expect(price({ skill: SPECIAL_OPS, round: 21, buildings })).toBeGreaterThan(0)
  // exe: 0x443923..0x443943 — ([game+0x490] − [game+0x4CC]) / 100 ≤ 10: 1099
  // hundredths is 10, 1100 is 11.
  expect(price({ skill: JETPACK, timeLeft: 10.99, buildings })).toBe(0)
  expect(price({ skill: JETPACK, timeLeft: 11, buildings })).toBe(2048 + 4000)
  // exe: 0x443949..0x443955 — [ai+0x51C], a flight this think: nothing.
  expect(price({ skill: JETPACK, flown: true, buildings })).toBe(0)
})

test('R5: several sides, a skill crate kept on a one-in-three draw at (R − d)/4 + 2000', { tag: '@nodata' }, () => {
  // exe: ai/targeting-arm.md § The spot of 50 and 57, 0x443986..0x443B53.
  expect(spotRange(JETPACK)).toBe(16384)
  expect(spotRange(SPECIAL_OPS)).toBe(32768)
  const lying = crate(4096, RIFLE)
  // rand() % 3 = 0 keeps it (0x443A9A..0x443AA9); the record's +8 becomes the
  // crate and its point the crate's (0x443AC8..0x443B39).
  expect(spot({ skill: JETPACK, players: 2, crates: [lying], rand: draws(3).rand })).toEqual({
    price: (16384 - 4096) / 4 + 2000,
    point: { x: 0, z: 4096 },
    crate: lying
  })
  expect(spot({ skill: JETPACK, players: 2, crates: [lying], rand: draws(1).rand })).toEqual({ price: 0, point: null, crate: null })
  // A health crate is not one (kind 0 or 2 only, 0x443999..0x4439A6); one
  // nearer than 512 on the flat or beyond R is passed without a draw
  // (0x443A82, 0x443A8E).
  const one = draws()
  const passed = [crate(0, null), crate(511, RIFLE), crate(16385, RIFLE)]
  expect(price({ skill: JETPACK, players: 2, crates: passed, rand: one.rand })).toBe(0)
  expect(one.drawn()).toBe(0)
})

test('R5: several sides, the nearest crate kept wins, the first on a tie', { tag: '@nodata' }, () => {
  // exe: 0x443AAF..0x443AC6 — a crate whose price does not beat the price so
  // far is passed.
  const far = crate(8192, RIFLE)
  const near = crate(2048, RIFLE)
  const twin = { ...near, x: 0.5 }
  const priced = spot({ skill: JETPACK, players: 2, crates: [far, near, twin], rand: draws(0, 0, 0).rand })
  expect(priced.price).toBe((16384 - 2048) / 4 + 2000)
  expect(priced.crate).toBe(near)
  // A crate the draw drops leaves the next its chance.
  expect(spot({ skill: JETPACK, players: 2, crates: [near, far], rand: draws(2, 0).rand }).crate).toBe(far)
})

test('R5: the campaign, a health crate at a quarter health, or an air-strike crate', { tag: '@nodata' }, () => {
  // exe: 0x443B58..0x443CBB — the first pickup within R that is a health crate
  // while the pig's points are at most its ceiling / 4: + (R − d)/4 + 3500…
  const health = crate(4096, null)
  expect(spot({ skill: JETPACK, me: ME({ health: 12.5 }), crates: [health] })).toEqual({
    price: 3072 + 3500,
    point: { x: 0, z: 4096 },
    crate: null
  })
  expect(price({ skill: JETPACK, me: ME({ health: 13 }), crates: [health] })).toBe(0)
  // …or a crate of 58 or 59: + (R − d)/4 + 3000; others are passed, and the
  // first that matches is the one.
  const strikes = [crate(1024, RIFLE), crate(4096, CLUSTER_AIR_STRIKE), crate(2048, AIR_STRIKE)]
  expect(spot({ skill: JETPACK, crates: strikes })).toEqual({ price: 3072 + 3000, point: { x: 0, z: 4096 }, crate: null })
  expect(price({ skill: JETPACK, crates: [crate(16385, AIR_STRIKE)] })).toBe(0)
  // 57's R is twice the jetpack's.
  expect(price({ skill: SPECIAL_OPS, round: 21, crates: [crate(20000, AIR_STRIKE)] })).toBe(Math.trunc((32768 - 20000) / 4) + 3000)
})

test('R5: an empty BIG_GUN of 100 points or more, + (R − d)/4 + 4000', { tag: '@nodata' }, () => {
  // exe: 0x443CC1..0x443D3D — the first building of kind BIG_GUN, [+0x4C] at
  // least 0x3200, not full ([+0xD8] ≠ [+0xE4]), within R.
  expect(spot({ skill: JETPACK, buildings: [gun(8192)] })).toEqual({ price: 2048 + 4000, point: { x: 0, z: 8192 }, crate: null })
  expect(price({ skill: JETPACK, buildings: [gun(8192, { aboard: 1 })] })).toBe(0)
  expect(price({ skill: JETPACK, buildings: [gun(8192, { health: 0x3200 - 1 })] })).toBe(0)
  expect(price({ skill: JETPACK, buildings: [gun(8192, { health: 0x3200 })] })).toBe(6048)
  expect(price({ skill: JETPACK, buildings: [gun(8192, { kind: PILLBOX })] })).toBe(0)
  expect(price({ skill: JETPACK, buildings: [gun(16385)] })).toBe(0)
  expect(price({ skill: SPECIAL_OPS, round: 21, buildings: [gun(20000)] })).toBe(Math.trunc((32768 - 20000) / 4) + 4000)
  // The first that passes is the one.
  expect(spot({ skill: JETPACK, buildings: [gun(1024, { aboard: 1 }), gun(4096), gun(2048)] }).point).toEqual({ x: 0, z: 4096 })
  // With no spot the price stays 0.
  expect(spot({ skill: JETPACK })).toEqual({ price: 0, point: null, crate: null })
})

test('R5: a BIG_GUN after a crate takes the point and keeps the crate’s price (exe defect)', { tag: '@nodata' }, () => {
  // exe: 0x443D1F..0x443DA3 — with a pickup taken the gun's 4000 is skipped,
  // its point written over the pickup's (docs/facts/exe-fixes.md).
  const strike = crate(4096, AIR_STRIKE)
  expect(spot({ skill: JETPACK, crates: [strike], buildings: [gun(8192)] })).toEqual({
    price: 3072 + 3000,
    point: { x: 0, z: 8192 },
    crate: null
  })
  // Several sides: the record stays about the crate, aimed at the gun.
  const lying = crate(4096, RIFLE)
  expect(spot({ skill: JETPACK, players: 2, crates: [lying], buildings: [gun(8192)], rand: draws(0).rand })).toEqual({
    price: 3072 + 2000,
    point: { x: 0, z: 8192 },
    crate: lying
  })
})

test('R6: just picked up is 5000 more, but a jetpack with no spot stays 0', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 7 and every case's end,
  // 0x443DE9..0x443E17 — the skill [ai+0x4E4]: +5000, unless 50 at price 0.
  expect(price({ skill: MINE, target: TOUGH(512), picked: MINE })).toBe(1625 + 5000)
  expect(price({ skill: MINE, target: TOUGH(512), picked: TNT })).toBe(1625)
  const me = ME({ z: -8000 })
  const target = TARGET()
  // An air strike at a lone target early on, kept only because it was just
  // picked up.
  expect(price({ skill: AIR_STRIKE, me, target, field: [me, target], picked: AIR_STRIKE })).toBe(5000)
  // 57 up to round 20: 0, +5000.
  expect(price({ skill: SPECIAL_OPS, round: 20, picked: SPECIAL_OPS })).toBe(5000)
  // 51 at 20 points or more: 0, +5000.
  expect(price({ skill: SUICIDE, picked: SUICIDE })).toBe(5000)
  // 50: none with no spot (0x443DFE..0x443E09); with one, +5000.
  expect(price({ skill: JETPACK, picked: JETPACK })).toBe(0)
  expect(price({ skill: JETPACK, picked: JETPACK, buildings: [gun(8192)] })).toBe(6048 + 5000)
})

test('#439: the think asks the charges’ price alone, the same as the whole case', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 1 (0x443710..0x4437DE) and the end of
  // every case (0x443DE9..0x443E17): 35..38, the charges.
  expect([34, MINE, AP_MINE, TNT, SUPER_TNT, JETPACK].map(isCharge)).toEqual([false, true, true, true, true, false])
  for (const skill of [MINE, AP_MINE, TNT, SUPER_TNT]) {
    for (const picked of [null, skill]) {
      const one = ask({ skill, target: TOUGH(2048), picked })
      expect(priceCharge(one), `${skill} ${picked}`).toBe(priceSpecial(one).price)
    }
  }
  expect(priceCharge(ask({ skill: MINE, target: TOUGH(512), picked: MINE }))).toBe(1625 + 5000)
  expect(() => priceCharge(ask({ skill: JETPACK }))).toThrow(RangeError)
})

test('#440: in a game of several players the jetpack’s record turns to the crate its spot search took', { tag: '@nodata' }, () => {
  // exe: ai/scorer-kind-2000.md § Case 2 (0x443916..0x443DA6): the crate in
  // `+8` (0x443AD3), and a BIG_GUN's point over it (0x443D41).
  const lying = crate(4096, RIFLE)
  const several = ask({ skill: JETPACK, players: 2, crates: [lying], buildings: [gun(8192)], rand: draws(0).rand })
  expect(priceSpecial(several)).toEqual({ price: 3072 + 2000, point: { x: 0, z: 8192 }, crate: lying })
})

test('#687 R1: 34’s point is the middle of the target’s group, or none when it stands alone', { tag: '@nodata' }, () => {
  // exe: ai/targeting-arm.md § The point the arm aims at — 0x447640 packs the
  // mean x and z of the target and the pigs not on the controller's side
  // within 1536 of it, divided with truncation (0x4478E0..0x447914).
  const me = ME()
  const target = TARGET({ x: 100, z: 3000 })
  const mate = TARGET({ id: 3, x: 600, z: 3501 })
  const far = TARGET({ id: 4, x: 100, z: 3000 + 1536 })
  const own = ME({ id: 5, x: 200, z: 2900 })
  const point = (field: FieldPig[]): unknown => priceSpecial(ask({ skill: 34, me, target, field })).point
  expect(point([me, target, mate])).toEqual({ x: 350, z: 3250 })
  // One of the computer's own and one 1536 off are not of the group.
  expect(point([me, target, mate, far, own])).toEqual({ x: 350, z: 3250 })
  expect(point([me, target, far, own])).toBeNull()
})
