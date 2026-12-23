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
  // 2, 1, 0x2000; within each, the slots from the first to the last, as they
  // lie.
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

/** A field with something for every kind to list: a building, a vehicle, a
 * crate, an enemy and a hurt friend, and a kit of every family. */
const FULL_FIELD = {
  carrying: slots(SKILL.BAYONET, SKILL.RIFLE, 17, 33, 52, 35, 50, 57),
  field: [ME, ENEMY, pig({ id: 3, side: 1, health: 10, maxHealth: 60 })],
  crates: [{ x: 100, y: 0, z: 0, skill: SKILL.RIFLE }],
  buildings: [{ id: 9, kind: 1 }],
  vehicles: [{ id: 7, kind: 0 }]
}

test('#1336 R1: with no target the lister lists nothing, for every bit of the mask', { tag: '@nodata' }, () => {
  // exe: ai/rethink-no-target.md § A re-think that starts with 0 — on the
  // target 0 the lister runs the picker (0x441A62..0x441A70), and still with
  // none it answers 0 before any kind is listed (0x441A83..0x441A97). On
  // foot, and inside a building and a vehicle, so kinds 0x100 and 0x400 have
  // a mount of their own to list.
  const seats: ListerAsk['inside'][] = [
    null,
    { mount: 'building', id: 9, kind: 1, magazine: slots(45) },
    { mount: 'vehicle', id: 7, kind: 0, magazine: slots(47) }
  ]
  for (const inside of seats) {
    for (let bit = 0; bit < 32; bit++) {
      const mask = 2 ** bit
      expect(listed({ ...FULL_FIELD, inside, target: null, mask }), `mask ${mask.toString(16)}, ${inside === null ? 'on foot' : inside.mount}`).toEqual([])
    }
    expect(listed({ ...FULL_FIELD, inside, target: null, mask: 0xffffffff })).toEqual([])
  }
})

test('#1336 R1: a medic with no enemy to target and a hurt friend lists the heal', { tag: '@nodata' }, () => {
  // exe: ai/walk-choice.md § The picker, in order — ORDERLY, MEDIC and
  // SURGEON take the nearest friend at 60% of its health or less (0x4497A0,
  // 0x44984C..0x4498BF) when no enemy is left; the lister then makes the heal
  // for a target of its own side (0x442164..0x44221A), beside the building,
  // the vehicle and the crate every target is offered (0x441AF5, 0x441BBF,
  // 0x441C8E), and no shot, blow or special kit, which want an enemy.
  const hurt = pig({ id: 3, side: 1, health: 10, maxHealth: 60 })
  expect(listed({ ...FULL_FIELD, field: [ME, hurt], me: { ...ME, rank: 13 }, target: hurt })).toEqual([
    'IntoBuilding:-1',
    'IntoVehicle:-1',
    'Crate:-1',
    'Heal:17',
    'Heal:33',
    'Heal:52'
  ])
})
