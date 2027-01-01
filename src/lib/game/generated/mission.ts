// The mission record a battle is played under: the one of the exe's 53 that gives
// it its mood and its colours.
//
// `[exe]` `frontend/level-code.md` § The parameters, `sky/notes.md` § Which map
// wears which mood: a listed level has its own record (0x41A552..0x41A569). A
// generated one has none, and the launch copies the FIRST record of the mood its
// sky names, `{6, 8, 2, 5}[sky]`: sunny, sunset, night, ominous
// (0x41A4E0..0x41A54E). The whole record, so its mood — the sky, the fog, the
// rain, the cold stand — and the colours it changes come of the one choice.
//
// A record is called by its map's name here, as the two tables of them are keyed
// (lib/game/sky.ts, lib/game/missionColours.ts).
//
// Pure: a level in, a map's name out.

import { MAP_SKY } from '../sky'
import type { GeneratedLevel } from './launch'
import type { LevelParameters } from './levelCode'

/** The mood each SKY state asks for (0x41A4E0..0x41A500). */
const SKY_MOODS: readonly number[] = [6, 8, 2, 5]

/** The first map, in the record table's order, whose mood is this sky's (0x41A510..0x41A533). */
export function missionOfSky(sky: LevelParameters['sky']): string {
  const mission = Object.keys(MAP_SKY).find((map) => MAP_SKY[map] === SKY_MOODS[sky])
  if (mission === undefined) throw new Error(`a generated level with a sky of ${sky}`)
  return mission
}

/** The map whose record a battle on `map` has: its own, or what a generated level's sky picks. */
export const missionOf = (map: string, generated: Pick<GeneratedLevel, 'parameters'> | null): string =>
  generated === null ? map : missionOfSky(generated.parameters.sky)
