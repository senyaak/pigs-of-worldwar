// PHASE 002 (domain) — WHAT A HIT DOES TO A PIECE OF SCENERY: the breakable's
// own TakeDamage 0x48D990 (lib/game/pieceDamage.ts). A piece the map marks
// fixed takes nothing; a hard hit gives a quarter of the piece's health back,
// once. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { isFixed, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { burst } from '../src/lib/game/blast'
import { breakableHealth, healsBack } from '../src/lib/game/breakable'
import type { BattleEvent } from '../src/lib/game/events'
import { PieceHit, healBackOf, takeDamage } from '../src/lib/game/pieceDamage'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { targetsOf } from '../src/lib/game/targets'

/** Bit 6 of field 13's low byte, the map's fixed bit on a record that does
 * not build a pig. */
const FIXED_BIT = 0x40
/** Bit 5 and bit 0: placed, in a one-player game. */
const PLACED = 0x21

/** A record of `name` with field 13 = `flags` and field 12 = `health` (0xFF
 * for the table's). */
const record = (name: string, id: number, flags = PLACED, health = 0xff): MapObject => {
  const fields = new Int16Array(31)
  fields[3] = id
  fields[8] = 4
  fields[9] = 1
  fields[10] = 4
  fields[12] = health
  fields[13] = flags
  return objectFromFields(name, fields)
}

test('R1: a fixed piece takes no damage, whatever hits it', { tag: '@nodata' }, () => {
  const [fixed] = targetsOf([record('STF01PPP', 1, PLACED | FIXED_BIT)])
  // exe: objects/fixed-bit.md § Its readers — TakeDamage's head,
  // `cmp byte [esi+0x28],1; je 0x48DBFB` at 0x48D999, returns at once: no
  // points off, no number, no break.
  expect(takeDamage(fixed, 25)).toBe(PieceHit.Refused)
  expect(fixed.health).toBe(60)
  expect(takeDamage(fixed, 1000)).toBe(PieceHit.Refused)
  expect(fixed.health).toBe(60)
  expect(fixed.atRest).toBe(true)
})

test('R1: a blast on CAMP-style fixed and loose floors hurts only the loose one', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const targets = targetsOf([record('STF01PPP', 1, PLACED | FIXED_BIT), record('STF01PPP', 2)])
  const [fixed, free] = targets
  // A charge of 25 points at the core, both floors on it.
  burst({ x: 0, y: 0, z: 0 }, { damage: 25 * DAMAGE_UNIT, reach: 1000 }, { pigs: () => [], targets, present: () => true, training: false }, (event) =>
    events.push(event)
  )
  // exe: 0x48D999 — the fixed floor returns before the number is made.
  expect(fixed.health).toBe(60)
  // exe: objects/breakable-wake.md § The heal-back — 60 − 25 = 35, under the
  // line of 40, so 15 back (0x48DBAE..0x48DBF8).
  expect(free.health).toBe(50)
  const damaged = events.flatMap((one) => (one.kind === 'damaged' ? [one.amount] : []))
  expect(damaged).toEqual([25])
  expect(targets).toHaveLength(2)
})

test('R2: a floor of 60 hit for 25 is left at 35 + 15 = 50, once', { tag: '@nodata' }, () => {
  const [floor] = targetsOf([record('STF01PPP', 1)])
  // exe: objects/breakable-wake.md § The heal-back — the floors' table health
  // is 7680, 60 points; the line trunc(2·7680/3) = 5120, 40 points
  // (0x48DBB7..0x48DBD6); the heal-back [obj+0xA8]/4 = 1920, 15 points
  // (0x48DBE1..0x48DBF8), and [obj+0x89] cleared (0x48DBE7).
  expect(floor.healBack).toEqual({ below: 40, amount: 15 })
  expect(takeDamage(floor, 25)).toBe(PieceHit.Hurt)
  expect(floor.health).toBe(50)
  expect(floor.atRest).toBe(false)
  // exe: 0x48DBD8 — the third test is [obj+0x89] = 1, which the first
  // heal-back cleared: a second hit under the line gives nothing back.
  expect(takeDamage(floor, 15)).toBe(PieceHit.Hurt)
  expect(floor.health).toBe(35)
})

test('R2: the line is strict and the table\'s; the quarter is of the record\'s own health', { tag: '@nodata' }, () => {
  // exe: 0x48DBD6 is `jge` — a piece left exactly on the line, 40 of 60, gets
  // nothing and stays at rest.
  const [onLine] = targetsOf([record('STF01PPP', 1)])
  takeDamage(onLine, 20)
  expect(onLine.health).toBe(40)
  expect(onLine.atRest).toBe(true)
  // …and the hit after it, under the line, does.
  takeDamage(onLine, 1)
  expect(onLine.health).toBe(54)

  // exe: objects/breakable-wake.md § The heal-back — the line is of the
  // table [0x4D6D18 + 4·kind] (0x48DBBD), the quarter of the maximum
  // [obj+0xA8], which field 12 overrides with field 12 · 128 (0x4A619F).
  // CAMP's door STW04_D2 carries 50: the line 40 of the table's 60, the
  // heal-back 1600, 12.5 points.
  const [door] = targetsOf([record('STW04_D2', 2, PLACED, 50)])
  expect(door.health).toBe(50)
  expect(door.healBack).toEqual({ below: 40, amount: 12.5 })
  takeDamage(door, 15)
  expect(door.health).toBe(47.5)

  // exe: a 50-point table: trunc(2·6400/3) = 4266 in 128ths.
  expect(healBackOf('BRIDGE_S', 50)).toEqual({ below: 4266 / 128, amount: 12.5 })
})

test('R2: the bushes, trees, flowers, the outhouse and the machine parts never get health back', { tag: '@nodata' }, () => {
  // exe: objects/breakable-wake.md § The heal-back — the constructor writes
  // [obj+0xB2] = 0 for the kinds 0x4C..0x6B (0x48D260..0x48D272), 0x1F and
  // 0x33, 0x34, 0x35, 0x37, 0x38, 0x3A, 0x3C, 0x3D, 0x3F, 0x40, 0x41
  // (0x48D274..0x48D2AE), the kind being the name's index less 0x1C; 44 names,
  // as `objects/breakable-wake.py --heal-back` prints them.
  const none = [
    'BOG',
    'WIN_SH', 'WIN_SV', 'CHIM', 'WIND2H', 'WIND2V', 'SWILLARM', 'SW2ARM', 'PIST', 'WATWHE',
    'CHIM2', 'RADAR',
    'BUSH1', 'BUSH2', 'BUSH3', 'STUMP1', 'STUMP2', 'TREEB', 'TREEG', 'TREEP', 'TREEPA',
    'TREEW', 'CACTUS', 'CACT2', 'BUSH1H', 'BUSH2H', 'BUSH3H', 'TREEBH', 'TREEBH1', 'TREEGH',
    'TREEGH1', 'TREEGH2', 'TREEPH', 'TREEPH1', 'TREEPH2', 'TREEPAH', 'TREEPAH1', 'TREEPAH2',
    'TREEWH', 'TREEWH1', 'FLOWERS', 'FLOWERS2', 'FLOWERS3', 'GRASS',
  ]
  expect(none).toHaveLength(44)
  for (const name of none) {
    expect(breakableHealth(name), `${name} is breakable`).not.toBeNull()
    expect(healsBack(name), name).toBe(false)
  }
  // exe: 0x48D2B0 writes 1 for every other kind — 0x36 WINDM, 0x39 SWILL1,
  // 0x3B SWILL2, 0x3E WATSTA among the machine parts' neighbours, RADAR1,
  // GRASS1 and GRASS2 past the greenery, a dummy (`damage/dummy.md`) and the
  // building sets.
  for (const name of ['WINDM', 'SWILL1', 'SWILL2', 'WATSTA', 'RADAR1', 'GRASS1', 'GRASS2', 'DUMMY', 'STF01PPP', 'BRIDGE_S']) {
    expect(healsBack(name), name).toBe(true)
  }
  const [tree] = targetsOf([record('TREEB', 1)])
  expect(tree.healBack).toBeNull()
  takeDamage(tree, 60)
  expect(tree.health).toBe(20)
})

test('R3: the fixed bit is field 13 bit 6, read off every breakable record', { tag: '@nodata' }, () => {
  // exe: objects/fixed-bit.md § Its writers — Map::Load copies bit 6 of field
  // 13's low byte into [obj+0x28] for a record that builds anything but a pig
  // (0x4A6162..0x4A616A).
  expect(isFixed(record('BRIDGE_S', 1, PLACED | FIXED_BIT))).toBe(true)
  expect(isFixed(record('BRIDGE_S', 2))).toBe(false)
  const [bridge, free] = targetsOf([record('BRIDGE_S', 1, PLACED | FIXED_BIT), record('BRIDGE_S', 2)])
  expect(bridge.fixed).toBe(true)
  expect(free.fixed).toBe(false)
  // exe: 0x48D999 — a breakable with it takes no damage at all.
  expect(takeDamage(bridge, 50)).toBe(PieceHit.Refused)
  expect(takeDamage(free, 50)).toBe(PieceHit.Broke)
})

test('UNCHANGED: a hit that leaves under a point breaks the piece, and a hit of nothing is refused', { tag: '@nodata' }, () => {
  const [floor, other, third] = targetsOf([record('STF01PPP', 1), record('STF01PPP', 2), record('STF01PPP', 3)])
  // exe: objects/breakable-wake.md § The heal-back — `cmp edi, 0x7f; jg` at
  // 0x48DB23: 0x7F or less breaks, before the heal-back is looked at.
  expect(takeDamage(floor, 59.25)).toBe(PieceHit.Broke)
  expect(floor.health).toBe(0)
  // …and exactly one point, 0x80, stands, and gets its 15 back.
  expect(takeDamage(other, 59)).toBe(PieceHit.Hurt)
  expect(other.health).toBe(16)
  // exe: weapons/hidden-pig-hit.md § `TakeDamage` — a hit of nothing returns
  // at 0x48D9A9.
  expect(takeDamage(third, 0)).toBe(PieceHit.Refused)
  expect(third.health).toBe(60)
})
