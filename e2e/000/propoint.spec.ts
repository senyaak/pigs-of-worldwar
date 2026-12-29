// PHASE 000 (formats) — the PROMOTION POINT over the shipped maps.
//
// The campaign's currency lies on the ground: object type 395, `PROPOINT`,
// eleven records across the 61 maps. This pins the census, because everything
// downstream is sized by it — the debrief pays out what was picked up
// (lib/game/save.ts, `missionReward`), and the exe's own bonus table promises
// up to five on a level where the maps place at most two.
//
// It is a spec rather than a comment because the number is what makes the
// feature testable in play at all: NINE maps out of sixty-one carry one, so
// "I never saw it" is the expected experience on the other fifty-two.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parsePog } from '../../src/lib/formats/pog'
import { PROPOINT_TYPE, isPickup } from '../../src/lib/game/obstacles'
import { pickupsOf } from '../../src/lib/game/pickups'

const maps = (): string[] => {
  const dir = path.join(GAME_DIR, 'Maps')
  return readdirSync(dir)
    .filter((name) => name.toUpperCase().endsWith('.POG'))
    .sort()
}

const objectsOf = (file: string): ReturnType<typeof parsePog> =>
  parsePog(readFileSync(path.join(GAME_DIR, 'Maps', file)))

test('PROPOINT is type 395, and nothing else is', () => {
  const byName = new Map<string, Set<number>>()
  for (const file of maps()) {
    for (const object of objectsOf(file)) {
      if (object.name !== 'PROPOINT' && object.type !== PROPOINT_TYPE) continue
      const seen = byName.get(object.name) ?? new Set<number>()
      seen.add(object.type)
      byName.set(object.name, seen)
    }
  }
  // One name, one type, and the type belongs to nobody else.
  expect([...byName.keys()]).toEqual(['PROPOINT'])
  expect([...(byName.get('PROPOINT') ?? [])]).toEqual([PROPOINT_TYPE])
})

test('#1669 R5: NINE maps carry one, and every one is a pickup, BAY’s too', () => {
  const all: string[] = []
  const unwritten: string[] = []
  for (const file of maps()) {
    const name = file.replace(/\.pog$/i, '')
    for (const object of objectsOf(file)) {
      if (object.type !== PROPOINT_TYPE) continue
      all.push(name)
      // exe: 0x4A5B40..0x4A5C0C, 0x4667DB..0x466829 — the loader and the touch
      // ask for the kind and not for field 14, which is 0 on BAY's and 19 on
      // every other.
      expect(isPickup(object), name).toBe(true)
      expect(pickupsOf([object]).map(({ kind }) => kind), name).toEqual(['point'])
      if (object.contents === null) unwritten.push(name)
    }
  }
  expect(all.length).toBe(11)
  expect(unwritten).toEqual(['BAY'])
  expect([...new Set(all)].sort()).toEqual([
    'BAY',
    'DESVAL',
    'EMPLACE',
    'EYRIE',
    'FJORDS',
    'GUNS',
    'LIBERATE',
    'MASHED',
    'TESTER'
  ])
})

test('a point is a pickup of its own KIND, never a crate', () => {
  const objects = objectsOf('LIBERATE.POG')
  const pickups = pickupsOf(objects)
  const points = pickups.filter((one) => one.kind === 'point')
  expect(points.length).toBe(1)
  // …and the crates on the same map are untouched by it.
  expect(pickups.filter((one) => one.kind === 'crate').length).toBeGreaterThan(0)
  // What the record SAYS is inside is read and never used: it reads the
  // same on ten of the eleven, which is why the kind carries the meaning.
  const record = objects.find((one) => one.type === PROPOINT_TYPE)
  expect(record?.contents).toEqual({ weapon: 1, amount: 1 })
})
