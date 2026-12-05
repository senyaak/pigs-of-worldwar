// PHASE 002 (domain) — the price of getting into a vehicle, the scorer's kind
// 0x200 (lib/game/vehiclePrice.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 0x200,
// into a vehicle (0x443454..0x443632) that adds it.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { buildingHealth } from '../src/lib/game/buildings'
import { mountMagazine } from '../src/lib/game/mounts'
import type { Seat } from '../src/lib/game/mountTerms'
import { priceIntoVehicle } from '../src/lib/game/vehiclePrice'
import type { IntoVehicleAsk, VehicleSpot } from '../src/lib/game/vehiclePrice'
import { vehicleHealth, vehicleMagazine, vehicleRoom } from '../src/lib/game/vehicles'
import { fieldPig } from './scorerPig'

// The vehicle kinds, `[V+0xA4]` (lib/game/vehicles.ts, `VEHICLE_NAMES`).
const AMLAUNCH = 0
const AM_TANK = 1
const BOAT = 2
const TANK = 3
const CARRY = 4

/** The pig: a GRUNT of 50 points, at full health unless told, at `z`. */
const ME = (health = 50, z = 0): FieldPig => fieldPig({ id: 1, side: 1, health, maxHealth: 50, z })

const FAR_TARGET = fieldPig({ id: 2, side: 2, x: 20000 })

const vehicle = (kind: number, over: Partial<VehicleSpot> = {}): VehicleSpot => ({
  x: 0,
  y: 0,
  z: 0,
  radius: 300,
  kind,
  health: vehicleHealth(kind),
  magazine: vehicleMagazine(kind),
  room: vehicleRoom(kind),
  aboard: 0,
  ...over
})

const price = (v: VehicleSpot, over: Partial<IntoVehicleAsk> = {}): number =>
  priceIntoVehicle({ me: ME(), vehicle: v, seat: null, target: FAR_TARGET, ...over })

/** + 20 × 150 points, a whole vehicle (0x443567..0x443583). */
const WHOLE = 20 * 150

test('R2: a TANK, AM_TANK or BOAT is 20 × its points − 15 × (d / 512), and a tank its rounds', { tag: '@nodata' }, () => {
  // exe: 0x4434B7..0x44354D — each loaded cell's round damage / 4, or 500
  // unlimited: a TANK's 47 (5120 / 4) and 48 unlimited, 1780; an AM_TANK's 48
  // unlimited and 49 (1920 / 4), 980 (`ai/scorer-arms.py`).
  expect(price(vehicle(TANK))).toBe(WHOLE + 1280 + 500)
  expect(price(vehicle(AM_TANK))).toBe(WHOLE + 500 + 480)
  // exe: 0x4434B9..0x4434BF — a BOAT is no tank: its points alone.
  expect(price(vehicle(BOAT))).toBe(WHOLE)
  // exe: 0x44354F..0x443565 — d 5120 is k 10: − 15 × 10.
  expect(price(vehicle(TANK), { me: ME(50, 5120) })).toBe(WHOLE + 1780 - 150)
  // exe: 0x443510..0x443514 — a cell of amount 0 adds nothing.
  const spent = vehicleMagazine(TANK).map((cell) => ({ ...cell, amount: 0 }))
  expect(price(vehicle(TANK, { magazine: spent }))).toBe(WHOLE)
})

test('R2: an AMLAUNCH or a CARRY, one under 25 points, a full one or one the target stands on is 0', { tag: '@nodata' }, () => {
  // exe: 0x44347F..0x44348A.
  expect(price(vehicle(AMLAUNCH))).toBe(0)
  expect(price(vehicle(CARRY))).toBe(0)
  // exe: 0x4434A2..0x4434B1 — `[V+0x4C]` / 128 under 25.
  expect(price(vehicle(TANK, { health: 25 * 128 - 1 }))).toBe(0)
  expect(price(vehicle(TANK, { health: 25 * 128 }))).toBe(20 * 25 + 1780)
  // exe: 0x44345E..0x443479 — `[V+0xA8]` = `[V+0x130]`.
  expect(price(vehicle(TANK, { aboard: 1 }))).toBe(0)
  // exe: 0x443495 — the roof test true.
  expect(price(vehicle(TANK), { target: fieldPig({ id: 2, side: 2, z: 200 }) })).toBe(0)
})

test('R2: the health terms compare the pig’s raw health with its ceiling in points', { tag: '@nodata' }, () => {
  // exe: 0x443589..0x4435CC — fild [pig+0x4C] (128ths) against a quarter and
  // a half of [esp+0x24] (points): 50 points' quarter is 12.5, its half 25.
  expect(price(vehicle(BOAT), { me: ME(12 / 128) })).toBe(WHOLE + 500)
  expect(price(vehicle(BOAT), { me: ME(13 / 128) })).toBe(WHOLE + 150)
  expect(price(vehicle(BOAT), { me: ME(25 / 128) })).toBe(WHOLE + 150)
  expect(price(vehicle(BOAT), { me: ME(26 / 128) })).toBe(WHOLE)
  // A pig with a point of health or more never meets either.
  expect(price(vehicle(BOAT), { me: ME(1) })).toBe(WHOLE)
})

test('R2: a pig already inside is offered no vehicle from a loaded building or a whole vehicle', { tag: '@nodata' }, () => {
  const gun: Seat = { mount: 'building', kind: 1, health: buildingHealth(1), magazine: mountMagazine('building', 1) }
  const shelter: Seat = { mount: 'building', kind: 5, health: buildingHealth(5), magazine: [] }
  const boat: Seat = { mount: 'vehicle', kind: BOAT, health: vehicleHealth(BOAT), magazine: [] }
  // exe: 0x4435D0..0x443632 — −250; a building with a round standing, 0; a
  // vehicle standing, 0; no half-health test here.
  expect(price(vehicle(TANK), { seat: gun })).toBe(0)
  expect(price(vehicle(TANK), { seat: shelter })).toBe(WHOLE + 1780 - 250)
  expect(price(vehicle(TANK), { me: ME(20), seat: shelter })).toBe(WHOLE + 1780 - 250)
  expect(price(vehicle(TANK), { seat: boat })).toBe(0)
  // exe: 0x443624 — `[+0x4C]` 25 or under, raw: wrecked, the price stands.
  expect(price(vehicle(TANK), { seat: { ...boat, health: 25 } })).toBe(WHOLE + 1780 - 250)
})
