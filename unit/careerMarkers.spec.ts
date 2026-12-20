// THE SQUAD ON ITS CAREERS' MARKERS (lib/game/careerMarkers.ts, issue #705).
//
// `[exe]` `turns/notes.md` § Who acts FIRST, in the disasm repo: in a game of
// one, `Map::Load`'s pass at 0x4A64E5..0x4A6802 moves each of the player's
// pigs onto a marker of its career. Every expected slot below is worked out by
// hand from the pass and its two tables, 0x4D9648 (the keys' order) and
// 0x4D9600 (the classes by rank), and not read off the code.
//
// Classes (lib/game/ranks.ts): 0 GRUNT, 1 GUNNER, 2 BOMBARDIER, 3 PYROTECH,
// 4 COMMANDO, 5 SAPPER, 11 ORDERLY, 12 MEDIC, 13 SURGEON, 14 HERO.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { careerKey, careerMarkers } from '../src/lib/game/careerMarkers'
import { mapSquads } from '../src/lib/game/muster'
import { DropLift } from '../src/lib/game/parachute'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { freshRotations } from '../src/lib/game/voiceRotations'

const EXE = SHIPPED_PATCHES
const FIXED = { ...SHIPPED_PATCHES, careerRanks: true }

test('a marker\'s class is made its career\'s key', { tag: '@nodata' }, () => {
  // exe: 0x4A6506 over the byte table 0x4A688C and the jump table 0x4A686C —
  // 0 → 0; 1..3 → 3; 4 → 16; 5..7 → 7; 8..10 → 10; 11..13 → 13; 14..16 → 16.
  expect([...Array(17).keys()].map(careerKey)).toEqual([0, 3, 3, 3, 16, 7, 7, 7, 10, 10, 10, 13, 13, 13, 16, 16, 16])
  // exe: 0x4A6504 — a class past 16 is left as it is, and so is no key.
  expect(careerKey(17)).toBeNull()
})

test('R1: each pig stands on a marker of its career, the keys in 0x4D9648\'s order', { tag: '@nodata' }, () => {
  // TRENCH's squad markers: HV_ME 1, ME_ME 11, then three GR_ME (the map's
  // POG). exe 0x4D9648 takes the medic key 13 first: the SURGEON in slot 1.
  // Then the heavy key 3 (ranks 3, 4, 5): nobody. Then the grunt key 0 for
  // each GR_ME in file order, walking 0x4D9600 forward: the two GRUNTs, then
  // the GUNNER (0, 11, 5, 8, 1). The HERO is left over and takes the HV_ME
  // (0x4A66B1).
  expect(careerMarkers([1, 11, 0, 0, 0], [1, 13, 0, 0, 14], EXE)).toEqual([4, 1, 2, 3, 0])

  // The order is the table's. exe 0x4D9648: 13 before 16 — a HERO both the
  // ME_ME (13, 14, 15) and the AC_ME (16, 15, 14 …) would take goes to the
  // ME_ME, though the AC_ME comes first in the file.
  expect(careerMarkers([16, 13], [14, 0], EXE)).toEqual([1, 0])
  // …3 before 16: the HV_ME takes the COMMANDO (3, 4) ahead of the CO_ME.
  expect(careerMarkers([4, 1], [4, 0], EXE)).toEqual([1, 0])
  // …and 16 before 0: a LE_ME takes a GRUNT before the GR_ME ahead of it.
  expect(careerMarkers([0, 14], [0, 0], EXE)).toEqual([1, 0])
})

test('R2: grunts\' markers take the lowest rank first, the top markers the highest', { tag: '@nodata' }, () => {
  // exe: 0x4A6639..0x4A6685 walks 0x4D9600 forward for key 0 —
  // 0, 11, 5, 8, 1, 12, 9, 6, 2, 13, 7, 10, 3, 4, 14, 15, 16.
  expect(careerMarkers([0, 0, 0], [3, 11, 0], EXE)).toEqual([2, 1, 0])
  // exe: 0x4A65EA..0x4A6635 walks it backward for key 16, from 0x4D9640.
  expect(careerMarkers([14, 14, 14], [0, 14, 4], EXE)).toEqual([2, 0, 1])
})

test('R3: an HV_ME marker never takes a GUNNER or a BOMBARDIER', { tag: '@nodata' }, () => {
  // exe: 0x4A6598..0x4A65E3 — key 3 asks for ranks 3, 4, 5, stepping up with
  // `inc edi` at 0x4A65DD. The GUNNER and the BOMBARDIER are taken by the
  // GR_ME instead, and the HV_ME gets the SURGEON left over.
  expect(careerMarkers([1, 0], [1, 13], EXE)).toEqual([1, 0])
  expect(careerMarkers([1, 0], [2, 13], EXE)).toEqual([1, 0])
  // …while a PYROTECH, a COMMANDO and a SAPPER are each the HV_ME's.
  for (const heavy of [3, 4, 5]) expect(careerMarkers([1, 0], [heavy, 13], EXE), `class ${heavy}`).toEqual([0, 1])
  // The same step on the other career keys: SURGEON's ME_ME asks for 13, 14,
  // 15, so it takes the HERO and passes the MEDIC by, who is the second GR_ME's
  // (0, 11, 5, 8, 1, 12).
  expect(careerMarkers([12, 0, 0], [12, 0, 14], EXE)).toEqual([2, 1, 0])
})

test('R3, patched: the career\'s own three ranks, top first', { tag: '@nodata' }, () => {
  // [exe-fix] docs/facts/exe-fixes.md: the step down 0x4D9648 lists each
  // career in (13 12 11, 10 9 8, 3 2 1, 7 6 5). Off in the shipped game.
  expect(SHIPPED_PATCHES.careerRanks).toBe(false)
  expect(careerMarkers([1, 0], [1, 13], FIXED)).toEqual([0, 1])
  expect(careerMarkers([1, 0], [2, 13], FIXED)).toEqual([0, 1])
  expect(careerMarkers([12, 0, 0], [12, 0, 14], FIXED)).toEqual([0, 1, 2])
})

test('R4: pigs left over take the markers left over, in order', { tag: '@nodata' }, () => {
  // exe: 0x4A66B1..0x4A66E2 — each pig still unplaced, in list order, takes
  // the first marker still free. Two HV_ME no grunt answers, and a marker
  // whose class is past 16 and so carries no key (0x4A6504).
  expect(careerMarkers([1, 1, 0], [0, 0, 0], EXE)).toEqual([2, 0, 1])
  expect(careerMarkers([17, 0], [0, 0], EXE)).toEqual([1, 0])
})

/** One of the player's markers: field 28 bit 0 (0x4A5D2A) on side bit 0. */
const mine = (id: number, type: number, extra: { inside?: boolean; parachute?: boolean } = {}): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = 1 | (extra.inside ? 0x20 : 0)
  return {
    name: type === 0 ? 'GR_ME' : 'HV_ME',
    id,
    type,
    x: id * 1000,
    y: 0,
    z: -id * 100,
    yaw: id / 10,
    box: { x: 0, y: 0, z: 0 },
    flags: 0x100 | (extra.parachute ? 0x40 : 0),
    contents: null,
    fields
  } as unknown as MapObject
}

/** The computer's marker, side bit 1. */
const theirs = (id: number): MapObject => ({ ...mine(id, 0), fields: new Int16Array(31), flags: 0x200 }) as unknown as MapObject

const OBJECTS = [mine(1, 1, { inside: true }), mine(2, 0, { parachute: true }), theirs(3)]
const OWN = {
  name: 'MINE',
  pigs: [
    { name: 'GUNNY', pigClass: 1, rotations: freshRotations(), identity: 0, origin: 0 },
    { name: 'DOC', pigClass: 13, rotations: freshRotations(), identity: 1, origin: 0 }
  ]
}

test('R4: a moved pig takes its new marker\'s position, inside bit and parachute bit', { tag: '@nodata' }, () => {
  const [ours] = mapSquads(OBJECTS, [{ name: 'A', pigNames: ['A'] }, { name: 'B', pigNames: ['B'] }], [], OWN)
  // The GUNNER goes to the GR_ME and the SURGEON is left the HV_ME (R3).
  // exe 0x4A6704..0x4A6763: the position is the new marker's…
  expect(ours.spawns.map((at) => [at.x, at.z])).toEqual([[2000, -200], [1000, -100]])
  // …0x4A6759, 0x4A6768: so is the inside byte, and 0x4A676E the parachute
  // byte, lifted by the pass itself (0x4A67AB).
  expect(ours.spawns.map((at) => at.startsInside)).toEqual([false, true])
  expect(ours.spawns.map((at) => at.drop)).toEqual([DropLift.Pass, undefined])
  // The pass writes nothing else: the facing (AddPig's, 0x4A5E1C..0x4A5E38)
  // and the record are the marker the pig was built on, in file order.
  expect(ours.spawns.map((at) => at.heading)).toEqual([0.1 + Math.PI, 0.2 + Math.PI])
  expect(ours.spawns.map((at) => at.record)).toEqual([1, 2])
  // The list, and so the turn order, stays the roster's.
  expect(ours.pigNames).toEqual(['GUNNY', 'DOC'])
  expect(ours.spawns.map((at) => at.listed)).toEqual([0, 1])
})

test('UNCHANGED: with more than one player the pass is not run', { tag: '@nodata' }, () => {
  // exe: 0x4A633A — the pass is the one-player arm; the others place each pig
  // on its own marker.
  const [ours] = mapSquads(OBJECTS, [{ name: 'A', pigNames: ['A'] }, { name: 'B', pigNames: ['B'] }], [], OWN, 2)
  expect(ours.spawns.map((at) => [at.x, at.z])).toEqual([[1000, -100], [2000, -200]])
})
