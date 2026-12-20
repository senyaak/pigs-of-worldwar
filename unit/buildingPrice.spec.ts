// PHASE 002 (domain) — the price of getting into a building, the scorer's kind
// 0x80 (lib/game/buildingPrice.ts), and the roof test 0x44A310 it asks
// (lib/game/roofTest.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 0x80,
// into a building (0x443000..0x443354) that adds it; the roof test against
// `ai/inside.md` § Kinds 0x80 and 0x200 (0x44A310..0x44A4F3).

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import type { Slot } from '../src/lib/game/inventory'
import { buildingHealth, buildingRoom } from '../src/lib/game/buildings'
import { priceIntoBuilding } from '../src/lib/game/buildingPrice'
import type { BuildingSpot, IntoBuildingAsk } from '../src/lib/game/buildingPrice'
import { LARD } from '../src/lib/game/nations'
import { mountMagazine } from '../src/lib/game/mounts'
import type { Seat } from '../src/lib/game/mountTerms'
import { standsOnTop } from '../src/lib/game/roofTest'
import { fromExeY } from '../src/lib/game/terrain'
import { vehicleHealth, vehicleMagazine } from '../src/lib/game/vehicles'
import { fieldPig } from './scorerPig'

// The building kinds, lib/game/buildings.ts `BUILDING_NAMES` from 1.
const BIG_GUN = 1
const M_TENT1 = 2
const PILLBOX = 4
const SHELTER = 5
const TENT_S = 6

/** The pig: a GRUNT of 50 points, at full health unless told, at `z`. */
const ME = (health = 50, z = 0): FieldPig => fieldPig({ id: 1, side: 1, health, maxHealth: 50, z })

/** The target, an enemy far off: nowhere near a roof or a gun. */
const FAR_TARGET = fieldPig({ id: 2, side: 2, x: 20000 })

/** The BIG_GUN's six cells as the exe's constructor writes them: {39, 3},
 * then one each of 40..44 (0x43F4B1; lib/game/buildings.ts). */
const GUN_MAGAZINE = [39, 40, 41, 42, 43, 44].map((skill) => ({ skill, amount: skill === 39 ? 3 : 1 }))

/** A building's full magazine, as the remake builds it. */
const fullMagazine = (kind: number): Slot[] => mountMagazine('building', kind)

/** A building of `kind` at the origin, whole, full of rounds, empty of pigs. */
const building = (kind: number, over: Partial<BuildingSpot> = {}): BuildingSpot => ({
  x: 0,
  y: 0,
  z: 0,
  radius: 300,
  kind,
  health: buildingHealth(kind),
  magazine: fullMagazine(kind),
  room: buildingRoom(kind),
  aboard: 0,
  holder: null,
  ...over
})

const price = (b: BuildingSpot, over: Partial<IntoBuildingAsk> = {}): number => {
  const me = over.me ?? ME()
  return priceIntoBuilding({ me, building: b, seat: null, target: FAR_TARGET, field: [me, FAR_TARGET], scriptPoint: false, aside: null, ...over })
}

/** + 10 × (B's points − h + c) for the pig at full health: B's points × 10
 * (0x443051..0x443071). */
const OWN = (points: number): number => 10 * points
/** + 5 × (40 − d / 512) at the pig's feet (0x443277..0x443297). */
const AT_FEET = 5 * 40
/** A BIG_GUN's full magazine, each cell's round's damage once:
 * 7680 + 3200 + 1920 + 2560 + 12800 + 1920 (`ai/scorer-arms.py`). */
const GUN_ROUNDS = 30080
/** A round in it, + 150 × (8 − a GRUNT's tier 0) (0x443108..0x44312F). */
const LOADED = 150 * 8

test('R1: a free, loaded BIG_GUN is about 33000, near or far', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 0x80 — 200 points, the six cells, the
  // tier term, and 5 per 512 of distance.
  expect(price(building(BIG_GUN))).toBe(OWN(200) + GUN_ROUNDS + LOADED + AT_FEET)
  expect(price(building(BIG_GUN))).toBe(33480)
  // exe: 0x443277..0x443297 — d 30000 is k 58: 5 × (40 − 58).
  expect(price(building(BIG_GUN), { me: ME(50, 30000) })).toBe(33480 - AT_FEET + 5 * (40 - 58))
  // exe: d held to 16 bits, k at most 127: never below 32800 whole.
  expect(price(building(BIG_GUN), { me: ME(50, 65535) })).toBe(33480 - AT_FEET + 5 * (40 - 127))
})

test('R1: a PILLBOX with rounds is about 4000', { tag: '@nodata' }, () => {
  // exe: 100 points, 45 and 46's rows 1024 + 512 (`ai/scorer-arms.py`), the
  // tier term (0x44308B..0x44312F).
  expect(price(building(PILLBOX))).toBe(OWN(100) + 1536 + LOADED + AT_FEET)
  expect(price(building(PILLBOX))).toBe(3936)
})

test('R1: an empty or damaged gun is worth less', { tag: '@nodata' }, () => {
  // exe: 0x4430D7 — a cell of amount 0 adds nothing and leaves `[esp+0x17]`
  // clear; 0x4432D3..0x4432DB — no round in B, −500.
  const empty = GUN_MAGAZINE.map((cell) => ({ ...cell, amount: 0 }))
  expect(price(building(BIG_GUN, { magazine: empty }))).toBe(OWN(200) + AT_FEET - 500)
  // exe: 0x44329A..0x4432CF — under 50 points −1000; under 25 −2000; under
  // 100 −500.
  expect(price(building(BIG_GUN, { health: 49 * 128 }))).toBe(OWN(49) + GUN_ROUNDS + LOADED + AT_FEET - 1000)
  expect(price(building(BIG_GUN, { health: 24 * 128 }))).toBe(OWN(24) + GUN_ROUNDS + LOADED + AT_FEET - 2000)
  expect(price(building(BIG_GUN, { health: 99 * 128 }))).toBe(OWN(99) + GUN_ROUNDS + LOADED + AT_FEET - 500)
})

test('R1: each enemy within 8192 of a gun or a pillbox adds its class and its nearness', { tag: '@nodata' }, () => {
  const me = ME()
  const at = (over: Partial<FieldPig>): FieldPig => fieldPig({ id: 3, side: 2, z: 4096, ...over })
  const withPig = (pig: FieldPig): number => price(building(PILLBOX), { me, field: [me, FAR_TARGET, pig] })
  // exe: 0x443183..0x4431C5 — d_B 4096: + 50 × class + 100 × ((8192 − 4096) / 512).
  expect(withPig(at({ rank: 0 })) - 3936).toBe(800)
  expect(withPig(at({ rank: 13 })) - 3936).toBe(50 * 13 + 800)
  // exe: 0x443194 — at 8192 or beyond, nothing.
  expect(withPig(at({ z: 8192 })) - 3936).toBe(0)
  // exe: 0x443157, 0x443164 — of the computer's side, or hidden, nothing.
  expect(withPig(at({ side: 1 })) - 3936).toBe(0)
  expect(withPig(at({ hidden: true })) - 3936).toBe(0)
  // #439 R3: exe: 0x44316E — nor the pig a laid charge set aside,
  // `[ai+0x3C8]` (0x446297, ai/executor-arms.md § The arms).
  const aside = at({ rank: 13 })
  expect(price(building(PILLBOX), { me, field: [me, FAR_TARGET, aside], aside: aside.id }) - 3936).toBe(0)
})

test('R1: a medic tent is nothing until the pig is down to a quarter, then 5000 more', { tag: '@nodata' }, () => {
  // M_TENT1 is 30 points: under 50, −1000; it holds no round, −500.
  const tail = AT_FEET - 1000 - 500
  // exe: 0x4431E2..0x44320F — h above c / 4: the price IS −5000.
  expect(price(building(M_TENT1))).toBe(-5000 + tail)
  // exe: 0x4431ED — h at c / 4 or under (12 of 50): +5000.
  expect(price(building(M_TENT1), { me: ME(12) })).toBe(10 * (30 - 12 + 50) + 5000 + tail)
  // exe: 0x4431F1..0x443208 — with `[ai+0x4F8]` set, at c / 2 or under too.
  expect(price(building(M_TENT1), { me: ME(25), scriptPoint: true })).toBe(10 * (30 - 25 + 50) + 5000 + tail)
  expect(price(building(M_TENT1), { me: ME(26), scriptPoint: true })).toBe(-5000 + tail)
})

test('R1: a shelter or a plain tent is little or nothing unless the pig is down to a quarter', { tag: '@nodata' }, () => {
  // exe: 0x443219..0x443244 — SHELTER ±1000; 100 points, no round −500.
  expect(price(building(SHELTER))).toBe(OWN(100) - 1000 + AT_FEET - 500)
  expect(price(building(SHELTER))).toBeLessThanOrEqual(0)
  expect(price(building(SHELTER), { me: ME(12) })).toBe(10 * (100 - 12 + 50) + 1000 + AT_FEET - 500)
  expect(price(building(SHELTER), { scriptPoint: true })).toBe(OWN(100) + 1000 + AT_FEET - 500)
  // exe: 0x443246..0x443271 — TENT_S ±250; 25 points, under 50 −1000.
  expect(price(building(TENT_S))).toBe(OWN(25) - 250 + AT_FEET - 1000 - 500)
  expect(price(building(TENT_S), { me: ME(12) })).toBe(10 * (25 - 12 + 50) + 250 + AT_FEET - 1000 - 500)
})

test('R1: a full building, one another uniform holds, or one the target stands on is 0', { tag: '@nodata' }, () => {
  // exe: 0x443013..0x443028 — `[B+0xD8]` = `[B+0xE4]`.
  expect(price(building(BIG_GUN, { aboard: 1 }))).toBe(0)
  // exe: 0x44302E..0x443039 — the first occupant's uniform `[+0x1E4]` not −1 and
  // not the pig's (0x43F8F0)…
  expect(price(building(SHELTER, { aboard: 1, holder: 2 }))).toBe(0)
  // …one side or not: FINAL's ACE does not go in beside IZZY, a Team Lard pig.
  const ace = { ...ME(12), nation: 3 }
  expect(price(building(SHELTER, { aboard: 1, holder: LARD }), { me: ace })).toBe(0)
  expect(price(building(SHELTER, { aboard: 1, holder: ace.side }), { me: ace })).toBe(0)
  // …and beside a pig in its own uniform it does.
  expect(price(building(SHELTER, { aboard: 1, holder: ace.nation }), { me: ace })).toBe(
    10 * (100 - 12 + 50) + 1000 + AT_FEET - 500
  )
  // exe: 0x443044 — the roof test true.
  const onRoof = fieldPig({ id: 2, side: 2, x: 100 })
  expect(price(building(BIG_GUN), { target: onRoof })).toBe(0)
})

test('R1: a pig already inside is offered no building from a loaded gun or a whole vehicle', { tag: '@nodata' }, () => {
  const gun: Seat = { mount: 'building', kind: BIG_GUN, health: buildingHealth(BIG_GUN), magazine: GUN_MAGAZINE }
  const shelter: Seat = { mount: 'building', kind: SHELTER, health: buildingHealth(SHELTER), magazine: [] }
  const tank: Seat = { mount: 'vehicle', kind: 3, health: vehicleHealth(3), magazine: vehicleMagazine(3) }
  // exe: 0x4432DF..0x443346 — inside something −250; in a building with a
  // round and standing, 0; in a vehicle standing, 0.
  expect(price(building(SHELTER), { me: ME(12), seat: gun })).toBe(0)
  expect(price(building(BIG_GUN), { seat: shelter })).toBe(33480 - 250)
  expect(price(building(BIG_GUN), { seat: tank })).toBe(0)
  // exe: 0x443343 — `[+0x4C]` 25 or under, raw: wrecked, the price stands.
  expect(price(building(BIG_GUN), { seat: { ...tank, health: 25 } })).toBe(33480 - 250)
  expect(price(building(BIG_GUN), { seat: { ...gun, health: 25 } })).toBe(33480 - 250)
  // exe: 0x44332A..0x443339 — in a building at half its ceiling or under, 0.
  expect(price(building(BIG_GUN), { me: ME(25), seat: shelter })).toBe(0)
})

test('the roof test: the target no lower than the object, within its radius + 100 on the flat', { tag: '@nodata' }, () => {
  const spot = { x: 0, y: 0, z: 0, radius: 300 }
  const target = (x: number, exeY = 0): FieldPig => fieldPig({ id: 2, side: 2, x }, exeY)
  // exe: ai/inside.md, 0x44A4B8..0x44A4BF — flat² < r² + 100.
  expect(standsOnTop(target(300), spot)).toBe(true)
  expect(standsOnTop(target(301), spot)).toBe(false)
  // exe: 0x44A372 — the target's body lower than the object's place: false.
  // The body is 160 over the soles (lib/game/aiGround.ts, `BODY_OVER_FEET`).
  const high = { ...spot, y: -fromExeY(160) }
  expect(standsOnTop(target(0), high)).toBe(true)
  const higher = { ...spot, y: -fromExeY(162) }
  expect(standsOnTop(target(0), higher)).toBe(false)
})
