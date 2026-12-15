// PHASE 002 (domain) — how FAR a blast reaches, in points at a distance.
// Pure, no Electron.
//
// Play asked for exactly this table (2026-08-27): "на 21 надамажил хотя я
// далеко отбежал — может какой лимитер не прочитали?… тесты у нас есть на
// дальность взрывов?" There were specs on the throw's geometry and none on
// the damage-over-distance, so 21 points could not be told from a bug.
//
// The numbers are the exe's own arithmetic (weapons/fire/blast-past-r.md § The
// damage past the falloff's zero, 0x48CBA0): the distance cut to a whole number
// (0x48CC2A), 512 off it, the divisor the row's radius + 195.96 − 512 cut
// (0x48CC4F), three quarters of the core lost over it (0x48CC5D), and what is
// left cut to whole points (0x477C3C..0x477C4D). Where it stops is the sweep's square
// (unit/blastCatch.spec.ts): the row's radius and 80 along x and along z.

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import { blastReach } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import { createBus } from '../src/lib/game/events'

const pigAt = (x: number, z: number, id: number): Pig =>
  ({
    id,
    name: `P${id}`,
    index: 0,
    health: 1000,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** What one blast deals to a pig standing at (x, z) from it on the flat. */
const dealt = (charge: { damage: number; reach: number }, x: number, z = 0): number => {
  const pig = pigAt(x, z, 1)
  burst(
    { x: 0, y: 0, z: 0 },
    charge,
    { pigs: () => [pig], targets: [], present: () => true, training: false },
    createBus().emit
  )
  return 1000 - pig.health
}

test('a GRENADE falls off over 707, its points cut', { tag: '@nodata' }, () => {
  const grenade = { damage: 3840, reach: blastReach(1024) }
  // exe: weapons/fire/blast-range-and-rim.md, 0x466F19, 0x4056E2, 0x48CC4F — a pig's
  // term is its box's corner radius, 195.96: 1024 + 195.96 − 512 is 707.96, cut.
  expect(grenade.reach).toBe(707)
  // exe: 0x48CC33 — whole inside 512.
  expect(dealt(grenade, 512)).toBe(30)
  // exe: 0x477C4A — 24.02 is 24, and 20.84 is 20, not 21.
  expect(dealt(grenade, 700)).toBe(24)
  expect(dealt(grenade, 800)).toBe(20)
  // exe: 0x48CC5D — 11.20 here: the quarter is at 512 + 707 = 1219, farther out.
  expect(dealt(grenade, 1103)).toBe(11)
  // exe: movement/box-sphere.md, 0x404200 — the square's side, strictly inside 1104.
  expect(dealt(grenade, 1104)).toBe(0)
  // …and on a diagonal the hurt goes on past the radius, inside the square: 900 and
  // 900 off is 1272 away, 5.83; 1000 and 1000 is 1414, 1.30.
  expect(dealt(grenade, 900, 900)).toBe(5)
  expect(dealt(grenade, 1000, -1000)).toBe(1)
})

test('TNT falls off over 1731: 50 at the core, 38 at two tiles, 22 at three and a half', { tag: '@nodata' }, () => {
  // Row 37: 6400 is fifty points over a 2048 field.
  const tnt = { damage: 6400, reach: blastReach(2048) }
  // exe: weapons/fire/blast-past-r.md, its table: "TNT, 50 pts, range 1731".
  expect(tnt.reach).toBe(1731)
  expect(dealt(tnt, 512)).toBe(50)
  // exe: 0x477C4A — 38.91 is 38.
  expect(dealt(tnt, 1024)).toBe(38)
  // exe: 0x48CC5D — 22.84: play's honest twenty-odd at three and a half tiles.
  expect(dealt(tnt, 1766)).toBe(22)
  // exe: 15.02 at the square's side (0x404200), and nothing past it.
  expect(dealt(tnt, 2127)).toBe(15)
  expect(dealt(tnt, 2128)).toBe(0)
})

test('the falloff is the exe\'s whole-number one: what it loses is cut first', { tag: '@nodata' }, () => {
  // exe: 0x48CC5D..0x48CC6F — a whole-number division toward zero, so the loss drops
  // its fraction and the hit keeps it: at 795 a grenade loses 1152.81 of 3840, taken as
  // 1152, and the 2688 left is twenty-one points; the plain division would leave 20.99.
  expect(dealt({ damage: 3840, reach: blastReach(1024) }, 795)).toBe(21)
})
