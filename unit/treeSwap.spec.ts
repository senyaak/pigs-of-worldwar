// THE MAP'S TREES AT EACH DETAIL LEVEL (lib/game/treeSwap.ts, issue #702 R4..R7).
// Pure; on the installed maps it is e2e/002/detail-level.spec.ts.
//
// Every row below is frontend/detail-level.md § The tree swap, 0x4A7240, in the
// disasm repo, typed out from the note's tables and not from the code's.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { DetailLevel } from '../src/lib/game/detailLevel'
import { nearestDisguise } from '../src/lib/game/hide'
import { isSolid } from '../src/lib/game/obstacles'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { swapModels, swapTrees } from '../src/lib/game/treeSwap'
import type { TreeSwap } from '../src/lib/game/treeSwap'

const ELEVATION = 1000

/** A record of `name` at ELEVATION, with a trunk of a box. */
const placed = (name: string, id = 1): MapObject => {
  const fields = new Int16Array(31)
  fields[1] = ELEVATION
  fields[3] = id
  fields[8] = 1
  fields[9] = 5
  fields[10] = 2
  return objectFromFields(name, fields)
}

/** A `rand` that answers these, one after another, and counts its calls. */
const dice = (...rolls: number[]): { random: () => number; drawn: () => number } => {
  let drawn = 0
  return { random: () => rolls[drawn++ % rolls.length] / 0x8000, drawn: () => drawn }
}

const HIGH: Omit<TreeSwap, 'random'> = {
  level: DetailLevel.High,
  networkGame: false,
  modelled: new Set(),
  patches: SHIPPED_PATCHES
}

/** What one placed `name` becomes, and how far up, when `rand` answers `roll`. */
const becomes = (name: string, roll: number, swap: Omit<TreeSwap, 'random'>): [string, number] => {
  const [one] = swapTrees([placed(name)], { ...swap, random: dice(roll).random })
  return [one.name, one.y - ELEVATION]
}

/** exe: 0x4A7289..0x4A73AA — each row in the order `rand % n` picks it. */
const AT_HIGH: [string, [string, number][]][] = [
  ['BUSH1', [['BUSH1H', 0]]],
  ['BUSH2', [['BUSH2H', 0]]],
  ['BUSH3', [['BUSH3H', 0]]],
  ['STUMP1', [['STUMP1', 1]]],
  ['STUMP2', [['STUMP2', 1]]],
  ['TREEB', [['TREEBH', 0], ['TREEBH1', 0]]],
  ['TREEG', [['TREEGH', 1], ['TREEGH1', 80], ['TREEGH2', -100]]],
  ['TREEP', [['TREEPH', -130], ['TREEPH1', -125], ['TREEPH2', -145]]],
  ['TREEPA', [['TREEPAH', 1], ['TREEPAH1', -145], ['TREEPAH2', -145]]],
  ['TREEW', [['TREEWH', 1], ['TREEWH1', 75]]],
  // 0x4A73B4..0x4A73CC: these two, placed as such, only move.
  ['TREEBH', [['TREEBH', -20]]],
  ['TREEBH1', [['TREEBH1', -150]]],
  // 0x4A73C6 → 0x4A7503: any other comes back as it came.
  ['TREEGH', [['TREEGH', 0]]],
  ['CRATE1', [['CRATE1', 0]]]
]

/** exe: 0x4A73D6..0x4A7504. */
const BELOW_HIGH: [string, string, number][] = [
  ['BUSH1H', 'BUSH1', 0],
  ['BUSH2H', 'BUSH2', 0],
  ['BUSH3H', 'BUSH3', 0],
  ['TREEBH', 'TREEB', 0],
  ['TREEBH1', 'TREEB', 0],
  ['TREEGH', 'TREEG', -30],
  ['TREEGH1', 'TREEG', -140],
  ['TREEGH2', 'TREEG', 40],
  ['TREEPH', 'TREEP', 130],
  ['TREEPH1', 'TREEP', 125],
  ['TREEPH2', 'TREEP', 145],
  ['TREEPAH', 'TREEPA', 0],
  ['TREEPAH1', 'TREEPA', 145],
  ['TREEPAH2', 'TREEPA', 145],
  ['TREEWH', 'TREEW', 0],
  ['TREEWH1', 'TREEW', -75],
  ['TREEG', 'TREEG', 0],
  ['STUMP1', 'STUMP1', 0]
]

test('R4: at High every bush and tree becomes an "H" one, moved by the note’s table', { tag: '@nodata' }, () => {
  for (const [name, stands] of AT_HIGH) {
    // exe: `rand % n`, 0x4A7295 (2), 0x4A72AB (2), 0x4A72C3, 0x4A72D7, 0x4A72EB (3).
    stands.forEach((stand, pick) => expect(becomes(name, pick, HIGH), `${name}, rand ${pick}`).toEqual(stand))
    // …of the whole fifteen bits `rand` answers, not of a small number.
    expect(becomes(name, 0x7fff, HIGH), `${name}, the last roll`).toEqual(stands[0x7fff % stands.length])
  }
})

test('R4: at Medium and at Low the map’s own "H" pieces become the plain ones', { tag: '@nodata' }, () => {
  for (const level of [DetailLevel.Medium, DetailLevel.Low]) {
    for (const [name, plain, lift] of BELOW_HIGH) {
      expect(becomes(name, 1, { ...HIGH, level }), `${name} at ${DetailLevel[level]}`).toEqual([plain, lift])
    }
  }
})

test('R4: the box is the record’s own and goes up and down with it', { tag: '@nodata' }, () => {
  // exe: 0x4A6245 gives the swapped piece the record's extents, seated on the
  // body, which 0x4A59DC has moved.
  const tree = placed('TREEG')
  const [swapped] = swapTrees([tree], { ...HIGH, random: dice(2).random })
  expect(swapped).toEqual({ ...tree, name: 'TREEGH2', y: ELEVATION - 100 })
})

test('R4: at High a pig has no plant to hide as', { tag: '@nodata' }, () => {
  // exe: weapons/espionage.md — HIDE's filter 0x47D450 takes no kind over 87
  // (0x47D457), a kind being the name's index less 0x1C; the "H" plants are 88 to
  // 103 (0x74..0x83). With none near, the crate.
  const map = [placed('TREEG'), placed('BUSH2', 2)]
  const at = { x: 0, y: 0, z: 0 }
  expect(nearestDisguise(swapTrees(map, { ...HIGH, random: dice(0).random }), [], at)).toBe('CRATE4')
  expect(nearestDisguise(swapTrees(map, { ...HIGH, level: DetailLevel.Low, random: dice(0).random }), [], at)).toBe('TREEG')
})

test('R6: the tree that is not drawn still stands in the way', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § On the shipped maps — only the model is
  // missing (0x45E1BD); the box is the record's, given after (0x4A6245).
  const [gone] = swapTrees([placed('TREEP')], { ...HIGH, random: dice(0).random })
  expect(isSolid(gone)).toBe(true)
  expect(gone.box).toEqual(placed('TREEP').box)
})

test('R5: a network game has the plain trees at every level', { tag: '@nodata' }, () => {
  // exe: 0x4A725E..0x4A7265 — the network flag [0x51ABC8] takes the down arm.
  const network = { ...HIGH, networkGame: true }
  expect(becomes('TREEG', 0, network)).toEqual(['TREEG', 0])
  expect(becomes('TREEGH', 0, network)).toEqual(['TREEG', -30])
})

test('R6: a tree whose "H" model the map has none of is swapped all the same', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § On the shipped maps — 0x4A7240 asks nothing
  // of the archive: 0x4A6D00 answers −1 only afterwards, and the piece is built
  // with no model (0x45E3DC → 0x45E44E) that the draw leaves out (0x45E1BD).
  expect(SHIPPED_PATCHES.treeModels).toBe(false)
  expect(becomes('TREEP', 0, { ...HIGH, modelled: new Set(['TREEP']) })).toEqual(['TREEPH', -130])
})

test('R6: with the patch on, that tree stays the plain one the map placed', { tag: '@nodata' }, () => {
  // docs/facts/exe-fixes.md — the patch over the defect above.
  const fixed = { ...HIGH, patches: { ...SHIPPED_PATCHES, treeModels: true } }
  expect(becomes('TREEP', 0, { ...fixed, modelled: new Set(['TREEP']) })).toEqual(['TREEP', 0])
  expect(becomes('TREEP', 0, { ...fixed, modelled: new Set(['TREEP', 'TREEPH']) })).toEqual(['TREEPH', -130])
  // …and the draw is taken either way, so the trees after it are the same ones.
  const roll = dice(1)
  swapTrees([placed('TREEP'), placed('TREEP', 2)], { ...fixed, random: roll.random })
  expect(roll.drawn()).toBe(2)
})

test('R7: each tree with a choice takes one draw of the load’s stream, and nothing else does', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § The tree swap — one call of `rand` (0x4AE3E0)
  // a tree, in the records' order; a bush, a stump and any other piece none.
  const map = ['TREEG', 'BUSH2', 'CRATE1', 'TREEP', 'STUMP1', 'TREEBH', 'TREEW'].map((name, i) => placed(name, i + 1))
  const high = dice(2, 1, 1)
  const names = swapTrees(map, { ...HIGH, random: high.random }).map((object) => object.name)
  expect(high.drawn()).toBe(3)
  expect(names).toEqual(['TREEGH2', 'BUSH2H', 'CRATE1', 'TREEPH1', 'STUMP1', 'TREEBH', 'TREEWH1'])
  // …and below High nobody rolls.
  for (const below of [{ level: DetailLevel.Medium }, { level: DetailLevel.Low }, { networkGame: true }]) {
    const none = dice(0)
    swapTrees(map, { ...HIGH, ...below, random: none.random })
    expect(none.drawn()).toBe(0)
  }
})

test('the loader is asked for every model a level may swap a record to', { tag: '@nodata' }, () => {
  // Both tables above, from either side.
  for (const [name, stands] of AT_HIGH) {
    for (const [stand] of stands) if (stand !== name) expect(swapModels([name])).toContain(stand)
  }
  for (const [name, plain] of BELOW_HIGH) if (plain !== name) expect(swapModels([name])).toContain(plain)
  expect(swapModels(['CRATE1'])).toEqual([])
})
