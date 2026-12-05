// PHASE 002 (domain) — the price of getting out of a building or a vehicle,
// the scorer's kinds 0x100 and 0x400 (lib/game/leavePrice.ts). Pure, no
// Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 0x100
// (0x443375..0x44344F, with `ai/inside.md` § Kind 0x100) and § Kind 0x400
// (0x443653..0x4436E7) that adds it.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { buildingHealth } from '../src/lib/game/buildings'
import { ALONE_PRICE, priceLeaveBuilding, priceLeaveVehicle } from '../src/lib/game/leavePrice'
import type { LeaveAsk } from '../src/lib/game/leavePrice'
import { mountMagazine } from '../src/lib/game/mounts'
import type { Seat } from '../src/lib/game/mountTerms'
import { vehicleHealth, vehicleMagazine } from '../src/lib/game/vehicles'
import { fieldPig } from './scorerPig'

const BIG_GUN = 1
const M_TENT1 = 2
const PILLBOX = 4
const SHELTER = 5
const TENT_S = 6
const TANK = 3
const CARRY = 4

const ME = (health = 50, z = 0): FieldPig => fieldPig({ id: 1, side: 1, health, maxHealth: 50, z })
const FAR_TARGET = fieldPig({ id: 2, side: 2, x: 20000 })

const inBuilding = (kind: number, over: Partial<Seat> = {}): Seat => ({
  mount: 'building',
  kind,
  health: buildingHealth(kind),
  magazine: mountMagazine('building', kind),
  ...over
})
const inVehicle = (kind: number, over: Partial<Seat> = {}): Seat => ({
  mount: 'vehicle',
  kind,
  health: vehicleHealth(kind),
  magazine: vehicleMagazine(kind),
  ...over
})

const ask = (seat: Seat, over: Partial<LeaveAsk> = {}): LeaveAsk => {
  const me = over.me ?? ME()
  return { me, seat, target: FAR_TARGET, field: [me, FAR_TARGET], alone: false, ...over }
}
const emptied = (seat: Seat): Seat => ({ ...seat, magazine: seat.magazine.map((cell) => ({ ...cell, amount: 0 })) })

test('R3: out of a building — a loaded gun is 0, an empty or broken one 1000 or 2000', { tag: '@nodata' }, () => {
  // exe: 0x4433B1..0x4433D1 — a cell with an amount: nothing.
  expect(priceLeaveBuilding(ask(inBuilding(BIG_GUN)))).toBe(0)
  expect(priceLeaveBuilding(ask(inBuilding(PILLBOX)))).toBe(0)
  // exe: 0x4433D7 — none: +1000.
  expect(priceLeaveBuilding(ask(emptied(inBuilding(BIG_GUN))))).toBe(1000)
  // exe: 0x443386..0x443397 — under 25 points: +1000 first.
  expect(priceLeaveBuilding(ask(inBuilding(BIG_GUN, { health: 24 * 128 })))).toBe(1000)
  expect(priceLeaveBuilding(ask(emptied(inBuilding(PILLBOX, { health: 24 * 128 }))))).toBe(2000)
})

test('R3: out of a medic tent above a quarter of its health, out of a shelter or tent at half', { tag: '@nodata' }, () => {
  // exe: 0x4433E2..0x443409 — c × 0.25 < h: +1000; else −500. 50's quarter
  // is 12.5.
  expect(priceLeaveBuilding(ask(inBuilding(M_TENT1), { me: ME(13) }))).toBe(1000)
  expect(priceLeaveBuilding(ask(inBuilding(M_TENT1), { me: ME(12) }))).toBe(-500)
  // A ceiling of 48: exactly a quarter, 12, is not more than it.
  const quarter = fieldPig({ id: 1, side: 1, health: 12, maxHealth: 48 })
  expect(priceLeaveBuilding(ask(inBuilding(M_TENT1), { me: quarter }))).toBe(-500)
  // …and under 25 points, 1000 more: 500 at a quarter or under.
  expect(priceLeaveBuilding(ask(inBuilding(M_TENT1, { health: 24 * 128 }), { me: ME(12) }))).toBe(500)
  // exe: 0x44340E..0x443430 — h at c / 2 or more: + 5 × h.
  expect(priceLeaveBuilding(ask(inBuilding(SHELTER), { me: ME(25) }))).toBe(125)
  expect(priceLeaveBuilding(ask(inBuilding(SHELTER), { me: ME(50) }))).toBe(250)
  expect(priceLeaveBuilding(ask(inBuilding(SHELTER), { me: ME(24) }))).toBe(0)
  // A TENT_S is 25 points whole: any damage puts it under, +1000.
  expect(priceLeaveBuilding(ask(inBuilding(TENT_S, { health: 24 * 128 }), { me: ME(24) }))).toBe(1000)
})

test('R3: asked alone, a price of exactly 0 is 10000; −500 stays', { tag: '@nodata' }, () => {
  // exe: 0x443434..0x44344F, 0x4436CC..0x4436E7 → 0x443F5F.
  expect(ALONE_PRICE).toBe(10000)
  expect(priceLeaveBuilding(ask(inBuilding(BIG_GUN), { alone: true }))).toBe(10000)
  expect(priceLeaveBuilding(ask(inBuilding(SHELTER), { me: ME(24), alone: true }))).toBe(10000)
  expect(priceLeaveBuilding(ask(inBuilding(M_TENT1), { me: ME(12), alone: true }))).toBe(-500)
  expect(priceLeaveVehicle(ask(inVehicle(TANK), { alone: true }))).toBe(10000)
})

test('R3: out of a vehicle — wrecked +3000, out of rounds +1000, its own crowding the target +2000', { tag: '@nodata' }, () => {
  // A whole, loaded TANK with no crowd round the target: 0.
  expect(priceLeaveVehicle(ask(inVehicle(TANK)))).toBe(0)
  // exe: 0x4436B9..0x4436C3 — `[V+0x4C]` under 25, raw: +3000.
  expect(priceLeaveVehicle(ask(inVehicle(TANK, { health: 24 })))).toBe(3000)
  expect(priceLeaveVehicle(ask(inVehicle(TANK, { health: 25 })))).toBe(0)
  // exe: 0x44368F..0x4436B1 — no cell with an amount: +1000. A carrier's one
  // cell is 62 with amount 0 (lib/game/vehicles.ts).
  expect(priceLeaveVehicle(ask(emptied(inVehicle(TANK))))).toBe(1000)
  expect(priceLeaveVehicle(ask(inVehicle(CARRY)))).toBe(1000)
  // exe: 0x44367E..0x443687 — 0x447640 round the target, n = 1 + others − own
  // within 1536, the pig itself counted: n ≤ 0, +2000.
  const target = fieldPig({ id: 2, side: 2, z: 1000 })
  const me = ME()
  expect(priceLeaveVehicle(ask(inVehicle(TANK), { me, target, field: [me, target] }))).toBe(2000)
  const enemy = fieldPig({ id: 3, side: 2, z: 1200 })
  expect(priceLeaveVehicle(ask(inVehicle(TANK), { me, target, field: [me, target, enemy] }))).toBe(0)
})
