// PHASE 000 (formats) — WHICH ART TAKES THE MISSION'S COLOURS (#1699), over the
// install's own files, through the loaders the battle uses (main/assets.ts).
//
// `library/palette-colour.md` (disasm repo) § The two places it is done: the
// record goes with the map's models (`MAPS\%s.MTD`, 0x48540A), its ground
// textures, the skins, faces, weapons and hats, and with nothing else. What the
// change does to a colour is held by unit/missionColours.spec.ts.

import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

import { GAME_DIR } from '../launch'
import { parseArchive } from '../../src/lib/formats/mad'
import { parsePtg } from '../../src/lib/formats/ptg'
import { groundRepaint, modelRepaint } from '../../src/lib/formats/repaint'
import { parseTim } from '../../src/lib/formats/tim'
import type { Tim } from '../../src/lib/formats/tim'
import { missionColoursFor } from '../../src/lib/game/missionColours'
import { loadGroundTim, loadMapObjects, loadModel, loadSky, loadTerrain, loadTims } from '../../src/main/assets'

const file = (...parts: string[]): string => path.join(GAME_DIR, ...parts)
const read = (...parts: string[]): Promise<Buffer> => fs.readFile(file(...parts))

/** A night map: nothing of the file's own colours is left in it. */
const NIGHT = missionColoursFor('BAY')
const asModel = modelRepaint(NIGHT)
const asGround = groundRepaint(NIGHT)

type Picture = Pick<Tim, 'rgba'>
/** Each picture's pixels as a digest: a hundred pictures to compare, not to print. */
const pixels = (pictures: readonly Picture[]): string[] =>
  pictures.map(({ rgba }) => createHash('sha256').update(rgba).digest('hex'))

async function archive(...parts: string[]): Promise<Buffer[]> {
  const data = await read(...parts)
  return parseArchive(data).entries.map((entry) => data.subarray(entry.offset, entry.offset + entry.size))
}

test("R1 a night map's ground and models are read in the night's colours", async () => {
  const ground = await read('Maps', 'BAY.PTG')
  const terrain = await loadTerrain(file('Maps', 'BAY.PMG'))
  expect(pixels(terrain.textures)).toEqual(pixels(parsePtg(ground, asGround)))
  expect(pixels(terrain.textures)).not.toEqual(pixels(parsePtg(ground)))

  const art = await archive('Maps', 'BAY.MTD')
  const { props } = await loadMapObjects(file('Maps', 'BAY.POG'))
  expect(props.length).toBeGreaterThan(0)
  for (const { name, textures } of props) {
    expect(pixels(textures), name).toEqual(pixels(art.map((entry) => parseTim(entry, asModel))))
  }
})

test("R1 the pigs' art is read in the colours it is asked in", async () => {
  for (const [models, name, textures] of [
    ['british.mad', 'pcgru_hi', 'british.mtd'],
    ['fhats.mad', 'br_hat', 'fhats.mtd'],
    ['weapons.mad', 'rocklau', 'weapons.mtd']
  ]) {
    const worn = await loadModel(file('Chars', models), name, NIGHT)
    const art = await archive('Chars', textures)
    expect(pixels(worn.textures), textures).toEqual(pixels(art.map((entry) => parseTim(entry, asModel))))
  }
  const faces = await archive('Chars', 'FACES.MTD')
  expect(pixels(await loadTims(file('Chars', 'FACES.MTD'), NIGHT))).toEqual(
    pixels(faces.map((entry) => parseTim(entry, asModel)))
  )
})

test("the ripple and the mine's picture go the ground's way, whole", async () => {
  // exe: water/drawing.md, scanner/visibility.md — both are handed to the
  // ground's own routine (dll 0x100076E0; 0x4A545C, 0x4A5620).
  for (const name of ['wat02.tim', 'Mine.tim']) {
    const art = await loadGroundTim(file('Language', 'Tims', name), NIGHT)
    expect(pixels([art]), name).toEqual(pixels([parseTim(await read('Language', 'Tims', name), asGround)]))
  }
})

test("UNCHANGED the effects' and the sky's art keep the files' colours", async () => {
  // exe: library/palette-colour.md — every other archive is loaded with no record.
  const effects = await archive('Language', 'Tims', 'EXPLTIMS.MAD')
  expect(pixels(await loadTims(file('Language', 'Tims', 'EXPLTIMS.MAD')))).toEqual(
    pixels(effects.map((entry) => parseTim(entry)))
  )
  const sky = await archive('Chars', 'NIGHT1.MAD')
  expect(pixels((await loadSky(GAME_DIR, 'night1')).textures)).toEqual(pixels(sky.map((entry) => parseTim(entry))))
})
