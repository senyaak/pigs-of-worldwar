// A generated level, loaded: its ground and its large objects made by the
// engine's generator, dressed out of the set's own files.
//
// `[exe]` `objects/hull-water-reach.md` § The generated level makes its own
// ground: for a map whose name starts `GEN`, `Map::Load` reads and parses the
// set's `MAPS\%s.GEN` (0x4A529C), writes the heights and tiles into the PMG
// buffer instead of opening the PMG (0x4A533A..0x4A534F), and walks the object
// list 0x454150 builds from the template POG instead of the POG's own records
// (0x4A5896). The making is the engine's (lib/game/generated/: `generateGround`,
// `largeObjects`); what comes off the disk is the `.GEN` text, the template
// POG, and the art — the set's `.PTG` textures and the models out of its `.MAD`.
//
// It is a job of the worker's (./worker/jobs.ts): the making alone is longer
// than a frame, and the main process answers everybody else meanwhile.
//
// The answer has the shape `loadTerrain` and `loadMapObjects` give a shipped
// map, so the battle that opens on it treats it as one.

import { promises as fs } from 'node:fs'

import { parsePog } from '../lib/formats/pog'
import { parsePtg } from '../lib/formats/ptg'
import { groundRepaint } from '../lib/formats/repaint'
import { SPAWNED_MODELS } from '../lib/game/ammo'
import { barrelModels } from '../lib/game/barrel'
import { parseGen } from '../lib/game/generated/genFile'
import { generateGround } from '../lib/game/generated/ground'
import { largeObjects } from '../lib/game/generated/largeObjects'
import type { LevelParameters } from '../lib/game/generated/levelCode'
import { GROUND_SET_MAPS } from '../lib/game/generated/levelCode'
import { missionOfSky } from '../lib/game/generated/mission'
import { missionColoursFor } from '../lib/game/missionColours'
import { fileIn, loadProps } from './assets'
import type { LoadedMapObjects, LoadedTerrain } from './assets'
import { buffersUnder } from './worker/thread'
import type { JobAnswer } from './worker/thread'

/** What the renderer asks for: the level's parameters, the generator's seed and
 * the pigs on the field, which the siting reads (0x452CC8..0x452CD5). */
export interface GeneratedLevelRequest {
  parameters: LevelParameters
  seed: number
  pigsOnField: number
}

export interface LoadedGeneratedLevel {
  terrain: LoadedTerrain
  objects: LoadedMapObjects
  /** The generator's stream after the object list (0x454150), where a network
   * game's drop goes on from (lib/game/generated/pigDrop.ts, `dropStream`). */
  generator: number
}

/** Build the level `request` names out of the set's files in `maps`, the
 * install's `Maps/` folder — the IPC handler's validated path. */
export async function loadGeneratedLevel(maps: string, request: GeneratedLevelRequest): Promise<LoadedGeneratedLevel> {
  const stem = GROUND_SET_MAPS[request.parameters.groundSet]
  const file = (ext: string): Promise<string> => fileIn(maps, `${stem}.${ext}`)
  const settings = parseGen((await fs.readFile(await file('GEN'))).toString('latin1'))
  const ground = generateGround(settings, request.parameters, request.seed, request.pigsOnField)
  const objects = largeObjects(ground, settings, parsePog(await fs.readFile(await file('POG'))))
  const colours = missionColoursFor(missionOfSky(request.parameters.sky))
  const textures = parsePtg(await fs.readFile(await file('PTG')), groundRepaint(colours))
  const names = objects.map((object) => object.name)
  const props = await loadProps(await file('MAD'), [...names, ...SPAWNED_MODELS, ...barrelModels(names)], colours)
  return { terrain: { blocks: ground.blocks, textures }, objects: { objects, props }, generator: ground.rand.state }
}

/** The level as the worker's job, its pictures, its models and its blocks
 * handed over. */
export async function generatedLevelJob({
  maps,
  request
}: {
  maps: string
  request: GeneratedLevelRequest
}): Promise<JobAnswer<LoadedGeneratedLevel>> {
  const level = await loadGeneratedLevel(maps, request)
  const { terrain, objects } = level
  const pictures = [...terrain.textures, ...objects.props.flatMap((prop) => prop.textures)]
  return {
    value: level,
    transfer: buffersUnder([
      ...terrain.blocks.flatMap(({ heights, shades }) => [heights, shades]),
      ...pictures.flatMap(({ rgba, palette, indices }) => [rgba, palette, indices]),
      ...objects.props.flatMap(({ model }) => [model.positions, model.normals, model.uvs, model.boneIndices])
    ])
  }
}
