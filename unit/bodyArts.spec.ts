// WHAT A BATTLE ASKS THE DISK FOR TO DRESS ITS PIGS (ui/bodyArts.ts): one read
// a nation, however many classes it fields, because each read decodes that
// nation's whole skin archive (main/assets.ts, `loadModels`; that one read
// decodes it once is `e2e/000/skin-archive.spec.ts`, which has the archives).
//
// The bridge is a stand-in, the models are empty.

import { test, expect } from '@playwright/test'

import { BodyModel } from '../src/lib/game/detailLevel'
import type { PaletteChange } from '../src/lib/formats/repaint'
import { FRONT_END_COLOURS, missionColoursFor } from '../src/lib/game/missionColours'
import { SKIN_ARCHIVES } from '../src/lib/game/nations'
import type { Bone, LoadModelsResult, Model, Texture } from '../src/renderer/src/api'
import { loadSoldiers } from '../src/renderer/src/ui/bodyArts'
import { createGruntParts } from '../src/renderer/src/ui/gruntParts'

/** Nations, `fetext`'s order (lib/game/nations.ts). */
const BRITISH = 0
const FRENCH = 1
/** Classes and the models that dress them (three/soldiers.ts, exe 0x4C2E50). */
const GRUNT = 0
const HEAVY = 1
const HEAVY_NEXT = 2
const MEDIC = 11

interface Ask {
  archive: string
  names: readonly string[]
  skins: string | undefined
  colours: PaletteChange | undefined
}

/** A night map's colours. */
const NIGHT = missionColoursFor('BAY')

const model = (vertexCount: number): Model => ({
  positions: new Float32Array(),
  normals: new Float32Array(),
  uvs: new Float32Array(),
  boneIndices: new Int16Array(),
  lightBone: 0,
  groups: [],
  triangleCount: 0,
  sourceTriangles: 0,
  sourceQuads: 0,
  vertexCount
})

const ROOT: Bone = { parentIndex: 0, x: 0, y: 0, z: 0 }

/** Every model name, told apart in the answer by its place in this list. */
const NAMES = ['pcgru_hi', 'pcgru_me', 'gr_hi', 'pchvy_hi', 'pchvy_me', 'hv_hi', 'pcmed_hi', 'pcmed_me', 'me_hi']

const skinsOf = (archive: string): Texture[] => [{ name: archive, width: 1, height: 1, rgba: new Uint8Array(4) }]

/** The bridge, keeping what it was asked; `broken` is an archive it cannot read. */
const listen = (broken?: string): Ask[] => {
  const asked: Ask[] = []
  let answering = false
  const loadModels = async (
    archive: string,
    names: readonly string[],
    skins?: string,
    colours?: PaletteChange
  ): Promise<LoadModelsResult> => {
    asked.push({ archive, names, skins, colours })
    // issue #1522 R2: no two decodings in one piece of the main process's time,
    // so a nation is asked for once the one before it is in.
    expect(answering, `${skins} asked for while another is read`).toBe(false)
    answering = true
    await Promise.resolve()
    answering = false
    if (skins === broken && broken !== undefined) return { ok: false, error: `${skins}: unreadable` }
    return {
      ok: true,
      models: names.map((name) => model(NAMES.indexOf(name))),
      textures: skinsOf(skins ?? SKIN_ARCHIVES[0]),
      skeleton: [ROOT]
    }
  }
  ;(globalThis as unknown as { window: unknown }).window = { api: { loadModels } }
  return asked
}

test('R1 a nation is asked for once, whatever classes it fields', { tag: '@nodata' }, async () => {
  const asked = listen()
  const loaded = await loadSoldiers([
    { pigClass: GRUNT, nation: BRITISH },
    { pigClass: HEAVY, nation: BRITISH },
    { pigClass: GRUNT, nation: FRENCH },
    { pigClass: MEDIC, nation: BRITISH },
    { pigClass: HEAVY_NEXT, nation: BRITISH },
    { pigClass: GRUNT, nation: FRENCH }
  ], NIGHT)
  // issue #1522 R1: each nation's skin archive is decoded once. The British one
  // is the archive paired with the models, so it goes unnamed.
  expect(asked.map((one) => one.skins)).toEqual([undefined, 'Chars/FRENCH.MTD'])
  // exe: frontend/detail-level.md, dll 0x10011F8A..0x10011FCA — a class is three
  // models, and one ask brings all three of all of them.
  expect(asked[0].names).toEqual(NAMES)
  // exe: library/palette-colour.md, 0x4861DC — every nation's skins are loaded
  // with the mission's record.
  expect(asked.map((one) => one.colours)).toEqual([NIGHT, NIGHT])
  expect(asked[1].names).toEqual(NAMES.slice(0, 3))

  if (!loaded.ok) throw new Error(loaded.error)
  expect(loaded.skeleton).toEqual([ROOT])
  expect(loaded.soldiers.map(({ base, nation }) => [base, nation])).toEqual([
    ['pcgru_me', BRITISH],
    ['pchvy_me', BRITISH],
    ['pcmed_me', BRITISH],
    ['pcgru_me', FRENCH]
  ])
  // Each class wears its own three, in its nation's skins.
  for (const { base, nation, models } of loaded.soldiers) {
    const first = NAMES.indexOf(base) - 1
    const worn = [models[BodyModel.Finest], models[BodyModel.Middle], models[BodyModel.Coarsest]]
    expect(worn.map((one) => one.model.vertexCount), base).toEqual([first, first + 1, first + 2])
    const archive = nation === FRENCH ? 'Chars/FRENCH.MTD' : 'Chars/british.mtd'
    expect(worn.map((one) => one.textures[0].name), base).toEqual([archive, archive, archive])
  }
})

test('R3 an archive that cannot be read fails the load with its own words', { tag: '@nodata' }, async () => {
  listen('Chars/FRENCH.MTD')
  const loaded = await loadSoldiers([
    { pigClass: GRUNT, nation: BRITISH },
    { pigClass: GRUNT, nation: FRENCH }
  ], NIGHT)
  // issue #1522 R3: as before it, and a battle whose pig art will not load does
  // not open (docs/facts/failures.md).
  expect(loaded).toEqual({ ok: false, error: 'Chars/FRENCH.MTD: unreadable' })
})

test("R5 (#1699) the load screen's grunt: the battle's colours after a battle, then TRENCH's again", { tag: '@nodata' }, async () => {
  const asked = listen()
  const gruntIn = createGruntParts()
  const worn = async (colours: PaletteChange): Promise<object> => {
    const loaded = await gruntIn(BRITISH, colours)
    if (!loaded.ok) throw new Error(loaded.error)
    return loaded.parts
  }
  // exe: library/palette-colour.md, 0x48604D — the front end's skins are loaded
  // once, with the table's second record, and every crossing wears them…
  const front = await worn(FRONT_END_COLOURS)
  expect(await worn(FRONT_END_COLOURS)).toBe(front)
  // …but the one straight after a battle, whose skins are not let go yet
  // (0x47E588 ahead of 0x47E6B9 and 0x47E6C6).
  expect(await worn(NIGHT)).not.toBe(front)
  await worn(FRONT_END_COLOURS)
  expect(asked.map((one) => one.colours)).toEqual([FRONT_END_COLOURS, NIGHT, FRONT_END_COLOURS])
})
