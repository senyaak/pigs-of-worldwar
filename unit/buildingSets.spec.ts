// PHASE 002 (drawing) — the faces of a building set the original never draws.
//
// `lib/game/buildingSets.ts` leaves a building set's see-through groups out of
// the model a record is drawn with, and `lib/formats/tim.ts`'s `hasKeyColour`
// says which textures are see-through. The shapes are the house's own: a wall
// with its corner stones over each end (CAMP.MAD's STW07PWW, `ST018`/`ST019`,
// docs/facts/wall-art.md), and a tree's keyed leaves, which stay.

import { test, expect } from '@playwright/test'

import type { Model, ModelGroup } from '../src/lib/formats/model'
import { hasKeyColour } from '../src/lib/formats/tim'
import { asDrawn, isBuildingSet } from '../src/lib/game/buildingSets'

/** A model's groups, each over six corners in a row; the rest of it unused here. */
const modelOf = (textures: readonly ModelGroup['texture'][]): Pick<Model, 'groups'> => ({
  groups: textures.map((texture, index) => ({ start: index * 6, count: 6, texture }))
})

/** Two texels of a 4-bit TIM, by palette index. */
const timOf = (palette: readonly number[], indices: readonly number[]) => ({
  palette: new Uint16Array(palette),
  indices: new Uint8Array(indices)
})

/** The wall's stone: no colour of it is 0. */
const OPAQUE = timOf([0x2108, 0x4210], [0, 1])
/** The corner stones: the colour 0 in use, their key holes. */
const KEYED = timOf([0x0000, 0x2108], [0, 1])

test('a texture is see-through when a texel uses the colour 0', { tag: '@nodata' }, () => {
  // exe: objects/prop-texturing.md, dll 0x1001350E — the page fitter's flag; the
  // test itself as objects/prop-keyed-faces.py makes it (dll 0x100134FC).
  expect(hasKeyColour(KEYED)).toBe(true)
  expect(hasKeyColour(OPAQUE)).toBe(false)
})

test('black with the semi-transparency bit alone does not make a texture see-through', { tag: '@nodata' }, () => {
  // exe: library/notes.md § Sprite TIM transparency, dll 0x100134FC — the word is
  // asked as the file has it; the bit goes only later (dll 0x100136F9).
  expect(hasKeyColour(timOf([0x8000, 0x2108], [0, 1]))).toBe(false)
})

test('a colour 0 no texel uses does not make a texture see-through', { tag: '@nodata' }, () => {
  // exe: objects/prop-keyed-faces.py, dll 0x100134FC — only a USED index is asked.
  expect(hasKeyColour(timOf([0x0000, 0x2108], [1, 1]))).toBe(false)
})

test('the building sets are the name table rows 0xAD..0x17B', { tag: '@nodata' }, () => {
  // exe: objects/prop-texturing.md, 0x45DF70..0x45DF81 — `STF01PPP` to `W1W07PWW`;
  // the rows either side, 0xAC and 0x17C, from the table at 0x4D9680.
  expect(isBuildingSet('STF01PPP')).toBe(true)
  expect(isBuildingSet('W1W07PWW')).toBe(true)
  expect(isBuildingSet('S1W07PWW')).toBe(false)
  expect(isBuildingSet('END_OF_SCENERY')).toBe(false)
  // The house's own walls, as CAMP.POG spells them, and the other five sets.
  for (const name of ['STW07PWW', 'stw04_w_', 'BRW06DW_', 'M1S_WD01', 'SNF01PPP', 'CAS_WD', 'W1W06_W_']) {
    expect(isBuildingSet(name), name).toBe(true)
  }
})

test('a building set is drawn without its corner stones', { tag: '@nodata' }, () => {
  // exe: objects/prop-texturing.md, 0x45DF70..0x45DF81, dll 0x10012E4B / 0x10012EA3
  // (texture −1), dll 0x1000D5B9 / 0x1000D5EC (skipped): STW07PWW's wall stays and
  // its two stone groups go.
  const wall = modelOf([0, 1, 2])
  const drawn = asDrawn('STW07PWW', wall, [OPAQUE, KEYED, KEYED])
  expect(drawn.groups).toEqual([{ start: 0, count: 6, texture: 0 }])
})

test('the groups a building set keeps keep their corners', { tag: '@nodata' }, () => {
  // Only the draw skips a face (dll 0x1000D5B9): the stones before the wall, as
  // SEPIA1's M1W05PPP lists them (docs/facts/wall-art.md), leave the wall where it was.
  const drawn = asDrawn('M1W05PPP', modelOf([1, 0]), [OPAQUE, KEYED])
  expect(drawn.groups).toEqual([{ start: 6, count: 6, texture: 0 }])
})

test('a model out of the building sets keeps its see-through faces', { tag: '@nodata' }, () => {
  // exe: objects/prop-texturing.md § The building sets — out of 0xAD..0x17B the flag
  // is 0 (0x45DF70..0x45DF81), and the trees, the barbed wire and the rest are drawn.
  const tree = modelOf([0, 1])
  for (const name of ['TREEG', 'BARBWIRE', 'CRATE1']) {
    expect(asDrawn(name, tree, [OPAQUE, KEYED]).groups, name).toEqual(tree.groups)
  }
})

test('a building set keeps a group whose texture is missing', { tag: '@nodata' }, () => {
  // The remake's own: no texture, nothing to ask, and it is drawn as before.
  expect(asDrawn('STW07PWW', modelOf([0, 5]), [OPAQUE]).groups).toHaveLength(2)
})
