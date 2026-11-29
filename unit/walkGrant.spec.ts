// PHASE 002 (domain) — a pig's WALK GRANT is its record's. Pure, no Electron.
//
// `+0x04` of each class-table record (0x4D02E0) is the sixteenths of the walk
// request a pig covers; `Pig::Pig` copies it to `[pig+0x3BC]` from the class
// in a game of one player (0x466AE8) and from the picked record in a game of
// more (0x466AFF). Every record read whole by `skills/class-records.py`
// (`skills/class-records.md`).

import { test, expect } from '@playwright/test'

import { recordFor } from '../src/lib/game/classRecords'
import { SWIMMERS } from '../src/lib/game/drowning'
import { CLASS_WALK_GRANT, FAMILY_WALK_GRANT, GRUNT_WALK_GRANT, walkGrantFor } from '../src/lib/game/walkGrant'

test('every class record carries its own walk grant', { tag: '@nodata' }, () => {
  // exe: skills/class-records.py, 0x4D02E4 + 128 * class — records 0..16
  expect(CLASS_WALK_GRANT).toEqual([13, 13, 13, 13, 15, 13, 13, 13, 13, 14, 14, 13, 13, 13, 15, 15, 15])
  // exe: skills/class-records.md — a GRUNT is record 0 and carries 13
  expect(GRUNT_WALK_GRANT).toBe(13)
})

test('every family record carries its own walk grant', { tag: '@nodata' }, () => {
  // exe: skills/class-records.py — records 17..22 carry 13, 13, 14, 14, 15, 15
  expect([...FAMILY_WALK_GRANT.entries()]).toEqual([
    [17, 13],
    [18, 13],
    [19, 14],
    [20, 14],
    [21, 15],
    [22, 15]
  ])
  for (const [record, grant] of FAMILY_WALK_GRANT) expect(walkGrantFor(record)).toBe(grant)
})

test('one player walks at the class’s grant, more at the family’s', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md, 0x466AE8 — one player: the class itself
  for (const [pigClass, grant] of CLASS_WALK_GRANT.entries()) {
    expect(walkGrantFor(recordFor(pigClass, 1)), `class ${pigClass}`).toBe(grant)
  }
  // exe: 0x466AFF — more than one player: the family record the picker chose.
  // A campaign COMMANDO walks at 15, an arena one at its family's 15 too; an
  // arena SNIPER (class 9, 14 of its own) at the spies' 14, an arena MEDIC
  // (class 12, 13 of its own) at the medics' 15.
  expect(walkGrantFor(recordFor(4, 2))).toBe(15)
  expect(walkGrantFor(recordFor(9, 2))).toBe(14)
  expect(walkGrantFor(recordFor(12, 1))).toBe(13)
  expect(walkGrantFor(recordFor(12, 2))).toBe(15)
  expect(walkGrantFor(recordFor(0, 2))).toBe(13)
})

test('every pig that swims walks at one grant, the 15 the route prices water in', { tag: '@nodata' }, () => {
  // exe: skills/class-records.py — the swimmers (drowning.ts `SWIMMERS`: the
  // commando and the top of the tree) are records 4, 14, 15, 16, all 15
  for (const pigClass of SWIMMERS) expect(walkGrantFor(pigClass), `class ${pigClass}`).toBe(15)
})
