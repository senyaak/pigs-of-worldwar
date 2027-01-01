// PHASE 002 (domain) — who wears what. Pure, no Electron, no installation.
//
// Three numbers get confused with each other and the game keeps them apart:
// the NATION a player picks, the SKIN every piece of art is indexed by, and
// the SLOT a map's spawn markers sit in. `Team::SkinOf` (0x4508E0) converts
// the first into the second; nothing converts the third into either.

import { test, expect } from '@playwright/test'

import {
  HAT_ARCHIVE,
  HAT_CLASSES,
  LARD,
  NATIONS,
  SKIN_ARCHIVES,
  SKIN_HATS,
  TEAM_COLOURS,
  bootCampEnemy,
  skinOf,
  teamColour
} from '../src/lib/game/nations'
import { NATION_COLOURS, nationArt, nationColour } from '../src/lib/game/pigmap'
import { mapSquads } from '../src/lib/game/muster'
import { spawnTeams } from '../src/lib/game/spawns'
import type { MapObject } from '../src/lib/formats/pog'
import type { Team } from '../src/lib/game/teams'
import { freshRotations } from '../src/lib/game/voiceRotations'

/** A spawn marker on `side`, optionally the campaign's own (record 0x58 bit 0). */
const marker = (side: number, player: boolean, x = 0): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = player ? 1 : 0
  return {
    name: 'GR_ME',
    id: x,
    type: 0,
    x,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

const teamList = (): Team[] =>
  ['BRITISH', 'FRENCH', 'AMERICAN', 'RUSSIAN', 'JAPANESE', 'GERMAN'].map((name) => ({
    name,
    pigNames: ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE']
  }))

test('a nation is not its skin, and the remap is the exe\'s own', { tag: '@nodata' }, () => {
  // Nation order: British, French, American, Russian, Japanese, German, Lard.
  // Skin order:   British, American, French, German, Russian, Japanese, Lard.
  expect([0, 1, 2, 3, 4, 5, 6].map(skinOf)).toEqual([0, 2, 1, 4, 5, 3, 6])
  // French is nation 1 and skin 2; American is nation 2 and skin 1 — the pair
  // that crosses over, and the reason indexing art by the nation is a bug.
  expect(skinOf(1)).toBe(2)
  expect(skinOf(2)).toBe(1)
  // Anything out of range is Lard, exactly as 0x450919 clamps — including the
  // 100 an uninitialised team record carries.
  expect(skinOf(-1)).toBe(LARD)
  expect(skinOf(7)).toBe(LARD)
  expect(skinOf(100)).toBe(LARD)
})

test('the art tables are all in SKIN order and all agree on their length', { tag: '@nodata' }, () => {
  expect(SKIN_ARCHIVES).toHaveLength(LARD + 1)
  expect(SKIN_HATS).toHaveLength(LARD + 1)
  expect(SKIN_ARCHIVES[skinOf(1)]).toContain('FRENCH')
  expect(SKIN_ARCHIVES[skinOf(2)]).toContain('AMERICAN')
  expect(SKIN_ARCHIVES[skinOf(LARD)]).toContain('TEAMLARD')
  expect(SKIN_HATS[skinOf(5)]).toBe('germh')
  expect(TEAM_COLOURS).toHaveLength(LARD + 1)
})

test("#717 a side's words are in its own colour, Team Lard's too", { tag: '@nodata' }, () => {
  // exe: the seven records at 0x4CF1E0, by skin (turns/strength-strip.md); a
  // name plate takes its own at 0x45A3F9..0x45A405, its arrow at
  // 0x45A937..0x45A950. Not the map marks' table 0x4C2E78, whose British green
  // is (0, 128, 0).
  expect([0, 1, 2, 3, 4, 5, LARD].map(teamColour)).toEqual([
    [70, 240, 70], // British
    [70, 70, 240], // French
    [70, 240, 240], // American
    [240, 70, 70], // Russian
    [240, 240, 70], // Japanese
    [255, 255, 255], // German
    [255, 32, 255] // Team Lard
  ])
})

test('only the heavy-gunner family wears a nation hat', { tag: '@nodata' }, () => {
  // `ClassToModel` (0x4C2E50) gives model type 2 to classes 1, 2 and 3 alone,
  // and the exe hangs a hat only on type 2 — every other class carries its
  // headgear in its own mesh.
  expect([...HAT_CLASSES].sort((a, b) => a - b)).toEqual([1, 2, 3])
  expect(HAT_CLASSES.has(0)).toBe(false)
  expect(HAT_CLASSES.has(14)).toBe(false)
  // …and the hats are looked up by SKIN, in the archive's own mesh order.
  expect(HAT_ARCHIVE).toContain('FHATS')
  expect(SKIN_HATS[skinOf(0)]).toBe('br_hat')
  expect(SKIN_HATS[skinOf(2)]).toBe('am_h')
  expect(SKIN_HATS[skinOf(LARD)]).toBe('pur_hat')
})

test('the pig map paints a territory by the same remap', { tag: '@nodata' }, () => {
  // `nationArt` IS `skinOf` now rather than a second copy of the table.
  expect(nationArt).toBe(skinOf)
  // French land takes the THIRD colour and American the second — the crossover
  // again, and the whole reason this remap exists.
  expect(nationColour(1)).toEqual(NATION_COLOURS[2])
  expect(nationColour(2)).toEqual(NATION_COLOURS[1])
  // Anything that is not a nation is the brown "nobody", one past Lard.
  expect(nationColour(99)).toEqual(NATION_COLOURS[7])
  expect(nationColour(-1)).toEqual(NATION_COLOURS[7])
})

test('the boot camp fields the nation after yours, wrapping', { tag: '@nodata' }, () => {
  expect(bootCampEnemy(0)).toBe(1)
  expect(bootCampEnemy(5)).toBe(0)
  // It never fields Lard, because it never leaves the six.
  for (let nation = 0; nation < NATIONS; nation++) {
    expect(bootCampEnemy(nation)).toBeLessThan(NATIONS)
    expect(bootCampEnemy(nation)).not.toBe(nation)
  }
})

test('the CAMPAIGN\'s own side comes first, even when its slot does not', { tag: '@nodata' }, () => {
  // DEVI's shape: slots 2 and 4, no slot 0, and the scripted flag on 4.
  const devi = [marker(2, false, 1), marker(2, false, 2), marker(4, true, 3), marker(4, true, 4)]
  const sides = spawnTeams(devi)
  expect(sides[0].map((spawn) => spawn.team)).toEqual([4, 4])
  expect(sides[1].map((spawn) => spawn.team)).toEqual([2, 2])
  // …and on an ordinary map the scripted side is already the lowest, so
  // nothing moves.
  const road = [marker(0, true, 1), marker(0, true, 2), marker(5, false, 3), marker(5, false, 4)]
  expect(spawnTeams(road)[0].map((spawn) => spawn.team)).toEqual([0, 0])
})

test('the squads wear what they are HANDED, not what the map slots them in', { tag: '@nodata' }, () => {
  const devi = [marker(2, false, 1), marker(2, false, 2), marker(4, true, 3), marker(4, true, 4)]
  // A British player against the Germans, on a map whose slots are 2 and 4.
  const squads = mapSquads(devi, teamList(), [0, 5])
  expect(squads.map((squad) => squad.nation)).toEqual([0, 5])
  expect(squads.map((squad) => squad.name)).toEqual(['BRITISH', 'GERMAN'])
  expect(squads.map((squad) => skinOf(squad.nation))).toEqual([0, 3])
})

test('the SAVE\'s squad takes the field: side 0 wears its names and RANKS', { tag: '@nodata' }, () => {
  const road = [
    marker(0, true, 1),
    marker(0, true, 2),
    marker(0, true, 3),
    marker(5, false, 4),
    marker(5, false, 5)
  ]
  const own = {
    name: 'MY TEAM',
    pigs: [
      { name: 'ALPHA', pigClass: 9, rotations: freshRotations(), identity: 0, origin: 0 },
      { name: 'BRAVO', pigClass: 0, rotations: freshRotations(), identity: 1, origin: 0 }
    ]
  }
  const squads = mapSquads(road, teamList(), [0, 5], own)
  // Two of the three markers are taken — the ROSTER's count, not the map's —
  // and the class on each is the pig's own rank, not the marker's.
  expect(squads[0].name).toBe('MY TEAM')
  expect(squads[0].pigNames).toEqual(['ALPHA', 'BRAVO'])
  expect(squads[0].spawns.map((at) => at.pigClass)).toEqual([9, 0])
  // The enemy's names are its own nation's, rolled (unit/nameRoll.spec.ts), as
  // many as its markers.
  expect(squads[1].name).toBe('GERMAN')
  expect(squads[1].pigNames).toHaveLength(2)
  for (const name of squads[1].pigNames) expect(teamList()[5].pigNames).toContain(name)
})

test('handed nothing, a side falls back on its own position', { tag: '@nodata' }, () => {
  // What a battle opened from the console gets, and what the headless spec
  // runs on: no campaign behind it, so no chosen uniforms.
  const road = [marker(0, true, 1), marker(0, true, 2), marker(5, false, 3), marker(5, false, 4)]
  expect(mapSquads(road, teamList(), []).map((squad) => squad.nation)).toEqual([0, 1])
})
