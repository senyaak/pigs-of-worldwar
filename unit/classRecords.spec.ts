// PHASE 002 (domain) — WHICH RECORD of the class table a pig is built from.
// Pure, no Electron.
//
// In a game of one player a pig's kit and health are its class's own row. In a
// game of more, the pig constructor turns the class into its FAMILY's record,
// 17..22, and the kit and the health come from that instead
// (`skills/class-records.md`, `Pig::Pig` 0x4669DE..0x466A65; every record read
// whole by `skills/class-records.py`).

import { test, expect } from '@playwright/test'

import { FIRST_FAMILY, ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { healableAmount } from '../src/lib/game/healing'
import { CLASS_HEALTH, FAMILY_HEALTH, maxHealthFor } from '../src/lib/game/health'
import { UNLIMITED } from '../src/lib/game/inventory'
import { FAMILY_KIT, outfit } from '../src/lib/game/kits'

const INF = UNLIMITED

/** The seventeen classes the table's own rows describe, 0..16. */
const CLASSES = Array.from({ length: CLASS_HEALTH.length }, (_, pigClass) => pigClass)

/** One pig of each class, in a battle of `players`, the way a battle builds
 * them — two sides, so the second side's pigs are fielded as well. */
function field(players: number): Pig[] {
  const game = new Game(
    {
      players: [
        { name: 'A', pigNames: CLASSES.map((pigClass) => `a${pigClass}`) },
        { name: 'B', pigNames: ['b'] }
      ],
      spawns: [
        ...CLASSES.map((pigClass) => ({ x: pigClass * 100, z: 0, pigClass })),
        { x: 0, z: 5000, pigClass: 0 }
      ]
    },
    players
  )
  return game.players.flatMap((player) => player.pigs)
}

test('one player: every pig is built from its own class', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md, 0x4669F5 — with `[0x5206F0] == 1` the record
  // is the class.
  for (const pigClass of CLASSES) expect(recordFor(pigClass, ONE_PLAYER)).toBe(pigClass)
  const pigs = field(ONE_PLAYER)
  for (const pig of pigs) {
    expect(pig.record).toBe(pig.pigClass)
    expect(pig.health).toBe(CLASS_HEALTH[pig.pigClass])
    expect(pig.carrying).toEqual(outfit(pig.pigClass))
  }
  // The grunt as it always was: fifty, bayonet, rifle, three grenades
  // (exe 0x4d02e0 record 0).
  expect(pigs[0].health).toBe(50)
  expect(pigs[0].carrying).toEqual([
    { skill: 3, amount: INF },
    { skill: 7, amount: INF },
    { skill: 19, amount: 3 }
  ])
})

test('more than one player: the class picks its family, 17..22', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md § The picker, 0x466A0A..0x466A65 — 0 → 17,
  // 1..3 → 18, 5..7 → 19, 8..10 → 20, 11..13 → 21, 4 and 14 up → 22.
  const families = CLASSES.map((pigClass) => recordFor(pigClass, 2))
  expect(families).toEqual([17, 18, 18, 18, 22, 19, 19, 19, 20, 20, 20, 21, 21, 21, 22, 22, 22])
  // Every class lands in a band: one past the table is still the heroes'.
  expect(recordFor(99, 2)).toBe(22)
  // Three and four players pick the same: the test is only "not one".
  expect(CLASSES.map((pigClass) => recordFor(pigClass, 4))).toEqual(families)
  expect(FIRST_FAMILY).toBe(17)
})

test('record 23 is never handed out', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md § The flag at 0x5207A6 is never set — its arm
  // in a one-player game needs a flag only ever written 0, and the families
  // stop at 22 (0x466A65).
  for (const players of [1, 2, 3, 4]) {
    for (const pigClass of [...CLASSES, 99]) {
      expect(recordFor(pigClass, players), `${players} players, class ${pigClass}`).not.toBe(23)
    }
  }
  expect(FAMILY_KIT.has(23)).toBe(false)
  expect(FAMILY_HEALTH.has(23)).toBe(false)
})

test('the families health is 60/70/75/70/70/65', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md (the table, `+0x00` in 128ths), read whole by
  // skills/class-records.py: 17..22 carry 60, 70, 75, 70, 70 and 65.
  expect([17, 18, 19, 20, 21, 22].map(maxHealthFor)).toEqual([60, 70, 75, 70, 70, 65])
})

test('the families kits, in the record s own order', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md (the table, pairs from `+0x08`, −1 unlimited),
  // read whole by skills/class-records.py.
  expect([...FAMILY_KIT.keys()]).toEqual([17, 18, 19, 20, 21, 22])
  expect(FAMILY_KIT.get(17)).toEqual([[3, INF], [30, INF], [21, 5], [7, INF], [20, 3]])
  expect(FAMILY_KIT.get(18)).toEqual([[1, INF], [29, INF], [28, 3], [6, INF], [14, 1]])
  expect(FAMILY_KIT.get(19)).toEqual([[1, INF], [30, INF], [37, 3], [12, INF], [27, 3]])
  expect(FAMILY_KIT.get(20)).toEqual([[2, INF], [30, INF], [55, INF], [11, INF], [26, 3]])
  expect(FAMILY_KIT.get(21)).toEqual([[2, INF], [30, INF], [52, INF], [8, INF], [18, 3]])
  expect(FAMILY_KIT.get(22)).toEqual([[5, INF], [29, INF], [50, 3], [9, INF]])
})

test('two players: every pig starts with its family s kit and health', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md — in a game of more than one player the kit
  // is copied from the picked record (0x466CB7) and the health taken from it
  // (0x466A8C); the class's own row is not read. The picker has no team test,
  // so the second side's grunt is a 17 too.
  const pigs = field(2)
  for (const pig of pigs) {
    const family = recordFor(pig.pigClass, 2)
    expect(pig.record, `class ${pig.pigClass}`).toBe(family)
    expect(pig.health, `class ${pig.pigClass}`).toBe(FAMILY_HEALTH.get(family))
    // …and re-sorted by skill at once (skills/slot-resort.md, 0x466D10).
    expect(pig.carrying, `class ${pig.pigClass}`).toEqual(
      (FAMILY_KIT.get(family) ?? []).map(([skill, amount]) => ({ skill, amount })).sort((a, b) => a.skill - b.skill)
    )
  }
  // A pig of each family, by name. The GRUNT: 60 points and a grenade launcher
  // where the campaign's grunt had fifty and grenades.
  const ofClass = (pigClass: number): Pig => pigs[pigClass]
  expect(ofClass(0).health).toBe(60)
  expect(ofClass(0).carrying.map((slot) => slot.skill)).toEqual([3, 7, 20, 21, 30])
  // The PYROTECH (3) is a gunner of the family, not its own 120.
  expect(ofClass(3).health).toBe(70)
  expect(ofClass(3).carrying.map((slot) => slot.skill)).toEqual([1, 6, 14, 28, 29])
  // The SABOTEUR (7): the engineers' 75.
  expect(ofClass(7).health).toBe(75)
  // The SNIPER (9) and the SURGEON (13): 70 each.
  expect(ofClass(9).health).toBe(70)
  expect(ofClass(13).health).toBe(70)
  // The COMMANDO (4) and the LEGEND (16) share the heroes' 65 — a far cry
  // from the 200 the legend has in the campaign.
  expect(ofClass(4).health).toBe(65)
  expect(ofClass(16).health).toBe(65)
  expect(ofClass(16).carrying.map((slot) => slot.skill)).toEqual([5, 9, 29, 50])
  // The other side's grunt.
  expect(pigs[CLASSES.length].record).toBe(17)
})

test('a family pig s ceiling is its family s health', { tag: '@nodata' }, () => {
  // exe: healing.ts's clamp is taken against `[pig+0x3B8]` (0x47bd42), the
  // ceiling the constructor kept — the record's health in a game of more than
  // one player (skills/class-records.md, 0x466A8C). A 16 LEGEND at 60 of its
  // family's 65 has five to gain, not the campaign's 140.
  const legend = field(2)[16]
  legend.health = 60
  expect(healableAmount(legend)).toBe(5)
  const campaignLegend = field(ONE_PLAYER)[16]
  campaignLegend.health = 60
  expect(healableAmount(campaignLegend)).toBe(20)
})
