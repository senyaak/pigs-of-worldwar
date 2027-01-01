// PHASE 002 (domain) — THE MISSION RECORD A GENERATED LEVEL IS PLAYED UNDER (#1414):
// its SKY row picks the record, and the mood and the colours are both off it. Pure,
// no installation.
//
// The source is `frontend/level-code.md` § The parameters, `sky/notes.md` and
// `library/palette-colour.md` in the disasm repo. lib/game/generated/mission.ts.
// That the loader colours the level's own art by it is
// unit/generatedLevelJob.spec.ts's; the canvas, e2e/002/generated-night.spec.ts.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { CustomRow, DEFAULT_STATES, ROW_STATES } from '../src/lib/game/generated/customLevel'
import { LevelSource, launchFromCode, launchFromStart } from '../src/lib/game/generated/launch'
import type { GeneratedLevel } from '../src/lib/game/generated/launch'
import { GROUND_SET_MAPS } from '../src/lib/game/generated/levelCode'
import { missionOf } from '../src/lib/game/generated/mission'
import { missionColoursFor } from '../src/lib/game/missionColours'
import { idleColdFor, nightFor, skyArchiveFor, skyFogFor, weatherFor } from '../src/lib/game/sky'
import * as sceneModule from '../src/renderer/src/three/scene'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { captureScreen } from '../src/renderer/src/ui/battle/lastScreen'
import { terrain, terrainBlocks } from './fixture'

/** A custom level with the SKY row at `sky`, on the set `theme`. */
const skied = (sky: number, theme = 3): GeneratedLevel => {
  const states = DEFAULT_STATES.map((state, row) => (row === CustomRow.Sky ? sky : row === CustomRow.Theme ? theme : state))
  const level = launchFromStart({ source: LevelSource.Custom, code: 'ABCDEFGHIJK', states }, 7)
  if (level === null) throw new Error('no generated level')
  return level
}

/** Each state of the row, and everything the mood it asks for decides. */
const SKIES = [
  // exe: 0x41A4E0..0x41A500 — {6, 8, 2, 5}; 0x4D5210 — the first record of each, records 0,
  // 6, 16 and 1 (sky/notes.md § Which map wears which mood).
  // exe: 0x4866B0 the archive, 0x485ED4 the fog's far end (× 8) and colour, 0x44F9ED the
  // rain, 0x496C70 the cold stand, 0x48936C the night.
  { word: 'SUNNY', record: 'ROAD', archive: 'sunny', far: 4048, colour: [208, 215, 224], weather: null, cold: false, night: false },
  { word: 'SUNSET', record: 'SNIPER', archive: 'sunset', far: 4048, colour: [255, 208, 159], weather: null, cold: false, night: false },
  { word: 'NIGHT', record: 'BAY', archive: 'night1', far: 2749, colour: [0, 0, 0], weather: null, cold: true, night: true },
  { word: 'GLOOMY', record: 'TRENCH', archive: 'ominous', far: 2125, colour: [143, 175, 205], weather: 'rain', cold: true, night: false }
] as const

// exe: library/palette-colour.md § What the records hold — step 1, step 2 less the library's 3,
// step 3, off those four records.
const COLOURS = [
  { towardsGrey: 0, lighter: 0, tint: { percent: 15, colour: [0, 25, 0] } },
  { towardsGrey: 0, lighter: -2, tint: { percent: 10, colour: [25, 0, 0] } },
  { towardsGrey: 2, lighter: 3, tint: { percent: 60, colour: [3, 3, 13] } },
  { towardsGrey: 0, lighter: 2, tint: null }
]

SKIES.forEach(({ word, record, archive, far, colour, weather, cold, night }, sky) => {
  test(`R1 ${word}: the first record of its mood, whatever the ground, and the sky, fog, rain, stand and colours off it`, { tag: '@nodata' }, () => {
    for (const [theme, map] of Object.values(GROUND_SET_MAPS).entries()) {
      const level = skied(sky, theme)
      expect(level.map).toBe(map)
      const mission = missionOf(level.map, level)
      expect(mission).toBe(record)
      expect(skyArchiveFor(mission)).toBe(archive)
      expect(skyFogFor(mission)).toMatchObject({ far: far * 8, color: colour })
      expect(weatherFor(mission)).toBe(weather)
      expect(idleColdFor(mission)).toBe(cold)
      expect(nightFor(mission)).toBe(night)
      expect(missionColoursFor(mission)).toEqual(COLOURS[sky])
    }
  })
})

test('R1 the SKY row has those four states, and a level from a code draws one of the first three', { tag: '@nodata' }, () => {
  expect(ROW_STATES[CustomRow.Sky]).toBe(SKIES.length)
  const seen = new Set<string>()
  for (let n = 0; n < 60; n++) {
    const level = launchFromCode(`AAAA${String.fromCharCode(65 + (n % 26))}${String.fromCharCode(65 + Math.trunc(n / 26))}`, DEFAULT_STATES)
    seen.add(missionOf(level.map, level))
  }
  // exe: 0x41A7B3..0x41A7C1 — rand % 3, never GLOOMY.
  expect([...seen].sort()).toEqual(['BAY', 'ROAD', 'SNIPER'])
})

test('unchanged: a listed level has its own record', { tag: '@nodata' }, () => {
  for (const map of ['CAMP', 'OASIS', 'LUNAR1']) expect(missionOf(map, null)).toBe(map)
})

test('R1 the battle stands its pigs in the cold stand at NIGHT and under GLOOMY, in the hot one else', { tag: '@nodata' }, () => {
  const flat = (): number => 0
  SKIES.forEach(({ cold, word }, sky) => {
    const level = skied(sky)
    const game = new Game({
      players: ['A', 'B'].map((name) => ({ name, pigNames: Array.from({ length: 8 }, (_, n) => `${name}${n}`) })),
      spawns: Array.from({ length: 16 }, (_, n) => ({ x: (n - 8) * 900, z: n < 8 ? -4000 : 4000, body: NO_BODY }))
    })
    const engine = createEngine({
      world: {
        game,
        blocks: terrainBlocks(flat),
        terrainArt: [],
        objects: [],
        clips: Array.from({ length: 128 }, () => ({ frameCount: 2, rotations: new Float32Array(2 * 45) })),
        skeleton: [],
        map: level.map,
        mission: missionOf(level.map, level),
        parachutes: false
      },
      bus: createBus(),
      onChanged: () => {},
      query: terrain(flat),
      seed: 7
    })
    const pigs = game.players.flatMap((player) => player.pigs)
    for (const pig of pigs) pig.holding = null
    const worn = new Set<number>()
    for (let n = 0; n < 1500; n++) {
      engine.update(STEP_SECONDS)
      for (const pig of pigs) worn.add(engine.anim.wornBy(pig).index ?? NaN)
    }
    // exe: 0x472290..0x472299 — clip 75 when `[game+0x328]` is 1, else 76.
    expect([75, 76].filter((clip) => worn.has(clip)), word).toEqual([cold ? 75 : 76])
  })
})

test('R1 the load screen\'s pig after the battle wears the same record\'s colours', { tag: '@nodata' }, () => {
  const picture = { width: 4, height: 3, getContext: () => ({ drawImage: () => {} }) }
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document')
  // The scene is a WebGL renderer, which needs a page: only its canvas is stood in for.
  const { ensureScene } = sceneModule
  Object.defineProperty(sceneModule, 'ensureScene', { value: () => ({ canvas: picture }) })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ ...picture }) } })
  try {
    const level = skied(2)
    const core = { canvasHost: {}, mode: null, hudCanvas: picture, state: { map: level.map, generated: level, game: null } }
    // exe: 0x47E588 ahead of 0x47E6C6 — the battle's own.
    expect(captureScreen(core as unknown as UiCore)?.colours).toEqual(COLOURS[2])
  } finally {
    Object.defineProperty(sceneModule, 'ensureScene', { value: ensureScene })
    if (before === undefined) Reflect.deleteProperty(globalThis, 'document')
    else Object.defineProperty(globalThis, 'document', before)
  }
})
