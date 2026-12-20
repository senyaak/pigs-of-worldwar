// PHASE 002 (domain) — the computer's lister 0x441A00: every deed a think
// lists, in the lister's order (lib/game/lister.ts). Pure, no Electron.
//
// Every expectation is a line of `ai/skill-choice.md` § The lister 0x441A00,
// kind by kind, or of `ai/inside.md` § What the lister offers a pig inside.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { UNLIMITED } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { Kind, RETRY_MASK, THINK_MASK, listDeeds } from '../src/lib/game/lister'
import type { ListerAsk } from '../src/lib/game/lister'
import { SKILL } from '../src/lib/game/skills'

const pig = (over: Partial<FieldPig> & { id: number; side: number }): FieldPig => ({
  x: 0,
  y: 0,
  z: 0,
  nation: over.side,
  rank: 0,
  health: 50,
  maxHealth: 50,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0,
  ...over
})

const ME = pig({ id: 1, side: 1 })
const ENEMY = pig({ id: 2, side: 0, z: 3000 })

const slots = (...skills: number[]): Slot[] => skills.map((skill) => ({ skill, amount: UNLIMITED }))

/** The deeds of a think, as `kind:skill` lines. */
const listed = (over: Partial<ListerAsk>): string[] =>
  listDeeds({
    mask: THINK_MASK,
    me: ME,
    carrying: [],
    inside: null,
    target: ENEMY,
    field: [ME, ENEMY],
    crates: [],
    buildings: [],
    vehicles: [],
    ...over
  }).map((deed) => `${Kind[deed.kind]}:${deed.skill}`)

test('R1: 56 SHOCKWAVE is never listed, nor 53, 54 or 55', { tag: '@nodata' }, () => {
  // exe: ai/skill-choice.md — the slot filters walk the slot that holds 56
  // and skip it: 1..5 at 0x441D8C, 6..32 at 0x441F88 and 0x442118,
  // {17, 33, 52} at 0x4421AF, the kind-0x2000 list at 0x44230E.
  const ace = slots(53, 54, 55, 56)
  expect(listed({ carrying: ace })).toEqual([])
  // Every kind of the lister: only the deeds that name no skill.
  expect(listed({ carrying: ace, mask: 0x3ffff })).toEqual(['Target:-1', 'Enemy:-1'])
  const friend = pig({ id: 3, side: 1, health: 10, maxHealth: 60 })
  expect(listed({ carrying: ace, mask: 0x3ffff, target: friend, me: { ...ME, rank: 12 } })).toEqual([
    'Target:-1',
    'Enemy:-1'
  ])
})

test('R1: a medic lists a heal for a hurt pig of its side', { tag: '@nodata' }, () => {
  // exe: 0x442164..0x44221A — classes 11..13 (0x442175..0x442186), each slot
  // of 17, 33 or 52 with an amount, the target of its side (0x4421C8) and not
  // at its ceiling (0x4421D0..0x4421D9).
  const hurt = pig({ id: 3, side: 1, health: 20, maxHealth: 60 })
  const kit = slots(SKILL.BAYONET, 17, 33, 52)
  for (const rank of [11, 12, 13]) {
    expect(listed({ me: { ...ME, rank }, carrying: kit, target: hurt }), `class ${rank}`).toEqual([
      'Heal:17',
      'Heal:33',
      'Heal:52'
    ])
  }
  // Not a medic: nothing (0x442186).
  expect(listed({ me: { ...ME, rank: 10 }, carrying: kit, target: hurt })).toEqual([])
  // At its ceiling: nothing (0x4421D9).
  expect(listed({ me: { ...ME, rank: 12 }, carrying: kit, target: { ...hurt, health: 60 } })).toEqual([])
  // Itself: only 33 MEDICINE BALL (0x4421DB..0x4421E2).
  expect(listed({ me: { ...ME, rank: 12, health: 10 }, carrying: kit, target: { ...ME, rank: 12, health: 10 } })).toEqual([
    'Heal:33'
  ])
  // A slot with no amount is not listed (0x4421BE).
  expect(
    listed({ me: { ...ME, rank: 12 }, carrying: [{ skill: 17, amount: 0 }, ...slots(52)], target: hurt })
  ).toEqual(['Heal:52'])
})

test('R1: on foot at an enemy — blows of 1..5, shots of 6..32, the special kit, in the lister’s order', { tag: '@nodata' }, () => {
  // exe: ai/skill-choice.md § The lister — kind 2 (0x441D8A..0x441D95), 1
  // (0x442118..0x442124) and 0x2000 (0x44230E..0x44232F), kinds in the order
  // 2, 1, 0x2000; slots in kit order within each.
  const kit = [...slots(SKILL.BAYONET, 33, SKILL.RIFLE, 35, 19), { skill: SKILL.GRENADE + 1, amount: 0 }, ...slots(51, 57)]
  expect(listed({ carrying: kit })).toEqual([
    'Blow:3',
    'Shot:7',
    'Shot:19',
    'Special:35',
    'Special:51',
    'Special:57'
  ])
  // A target inside a building or a vehicle is offered no blow (0x441DA3..0x441DAB).
  expect(listed({ carrying: kit, target: { ...ENEMY, inside: { mount: 'vehicle', kind: 0 } } })).toEqual([
    'Shot:7',
    'Shot:19',
    'Special:35',
    'Special:51',
    'Special:57'
  ])
})

test('R1: inside, the mount’s own rounds, never the pig’s slots', { tag: '@nodata' }, () => {
  // exe: ai/inside.md § What the lister offers a pig inside — kind 1 the
  // magazine's cells with an amount (0x441FF1..0x442072), no blow in a
  // building (0x441D66), kind 0x2000 only the air calls 57..59 (0x4422C0),
  // and kind 0x100 its own building.
  const pillbox = { mount: 'building' as const, id: 9, kind: 4, magazine: [{ skill: 45, amount: 3 }, { skill: 46, amount: 0 }] }
  expect(listed({ carrying: slots(SKILL.BAYONET, SKILL.RIFLE, 35, 58), inside: pillbox })).toEqual([
    'OutOfBuilding:-1',
    'Shot:45',
    'Special:58'
  ])
  // In a vehicle: a blow of 0x43 (0x441D3E) and out of its own vehicle.
  const tank = { mount: 'vehicle' as const, id: 7, kind: 0, magazine: [{ skill: 47, amount: 5 }] }
  expect(listed({ carrying: slots(SKILL.RIFLE), inside: tank })).toEqual(['OutOfVehicle:-1', 'Blow:67', 'Shot:47'])
})

test('R1: the crates, the target once more, and the kinds the think’s mask leaves out', { tag: '@nodata' }, () => {
  // exe: kind 0x40 on foot with fewer than 15 slots (0x441C8E..0x441CF9),
  // listed before kind 2.
  const crates = [{ x: 100, y: 0, z: 0, skill: SKILL.RIFLE }]
  expect(listed({ carrying: slots(SKILL.RIFLE), crates })).toEqual(['Crate:-1', 'Shot:7'])
  expect(listed({ carrying: slots(...new Array(15).fill(SKILL.RIFLE)), crates })[0]).toBe('Shot:7')
  // The turn's re-think on the target lists kind 0x10000 alone (0x441798).
  expect(listed({ carrying: slots(SKILL.RIFLE), mask: RETRY_MASK })).toEqual(['Target:-1'])
  // Kind 4 and kind 0x20000 are not in the think's mask 0x27D3 (0x4C2EA0).
  expect(listed({ carrying: slots(SKILL.RIFLE), mask: Kind.Enemy | Kind.Stand })).toEqual(['Stand:7', 'Enemy:-1'])
})
