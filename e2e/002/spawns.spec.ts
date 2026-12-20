// PHASE 002 (app) — the squads come off the map, not off a search.
//
// A map's .POG carries `*_ME` markers: a position, a facing, a class, and a
// SIDE in the high byte of the flags word (one bit each, six of them for
// the game's six nations). Every shipped map partitions cleanly along it,
// so a battle can be fielded exactly where the original fielded one.
//
// LIBERATE is the map to test on: its two sides are five distinct class
// groups between them (SB, LE, GR against SP and HV), so the class, the
// side and the art all have something to be wrong about.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { swapMap } from '../controller'
import { GAME_DIR } from '../launch'
import { existsForPlayers, parsePog } from '../../src/lib/formats/pog'
import { MAX_TEAMS, battleSides, mapSpawns, spawnTeams } from '../../src/lib/game/spawns'
import { PLAYERS, fielded } from '../../src/lib/game/muster'
import { CAMPAIGN, MAP_NAMES } from '../../src/lib/game/missions'
import type { SpawnPoint } from '../../src/lib/game/spawns'
import { classArt } from '../../src/renderer/src/three/soldiers'
import { openBattle } from '../load'

const pog = (name: string): ReturnType<typeof parsePog> =>
  parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${name}.POG`)))

test('the sides are one bit each, and every map partitions along them', () => {
  // The skirmish arenas field four sides of five.
  expect(spawnTeams(pog('ARTGUN')).map((side) => side.length)).toEqual([5, 5, 5, 5])
  // A campaign map fields two.
  expect(spawnTeams(pog('LIBERATE')).map((side) => side.length)).toEqual([5, 5])
  // FINAL is the one that uses all six bits — which is what says they ARE
  // six independent bits rather than a number…
  expect(new Set(mapSpawns(pog('FINAL')).map((spawn) => spawn.team)).size).toBe(MAX_TEAMS)
  // …and it still fields two: exe 0x4A6052..0x4A6110 puts every computer
  // marker on the one computer side, its bit unread (army/final-army.md § 2).
  expect(spawnTeams(pog('FINAL')).map((side) => side.length)).toEqual([5, 6])

  // The training ground carries exactly one marker, because it is a
  // tutorial and not a battle — and that ONE side is what it fields.
  expect(mapSpawns(pog('CAMP'))).toHaveLength(1)
  expect(battleSides(pog('CAMP'), 2).map((side) => side.length)).toEqual([1])
})

test('a map does not field the same squad in every game', () => {
  // BOOM stacks two sets of markers on one side bit — and the low byte of the
  // flags is what tells them apart. Read whole, bit 2 names ten pigs: five of
  // a player's and five of the computer's, which are a side of their own (exe:
  // 0x4A6052..0x4A6110, army/final-army.md § 2).
  const onBits = mapSpawns(pog('BOOM')).map((spawn) => spawn.team)
  expect([...new Set(onBits)].map((bit) => onBits.filter((one) => one === bit).length).sort((a, b) => b - a)).toEqual([10, 5, 5, 5])
  expect(spawnTeams(pog('BOOM')).map((side) => side.length)).toEqual([5, 5, 5, 5, 5])

  // The loader's own test sorts them out, and what falls out is the
  // campaign against the skirmish: ONE player gets two sides, a squad
  // against five snipers; two or more get the arena's four sides of five
  // grunts. The snipers and the grunts stand on the very same spots.
  const forPlayers = (players: number): SpawnPoint[][] =>
    spawnTeams(pog('BOOM').filter((object) => existsForPlayers(object, players)))
  expect(forPlayers(1).map((side) => side.length)).toEqual([5, 5])
  expect(forPlayers(1)[1].map((at) => at.marker)).toEqual(Array(5).fill('SN_ME'))
  for (const players of [2, 3, 4]) {
    expect(forPlayers(players).map((side) => side.length)).toEqual([5, 5, 5, 5])
    expect(forPlayers(players)[1].map((at) => at.marker)).toEqual(Array(5).fill('GR_ME'))
  }
  // The same five spots, in whatever order the file lists them.
  const spots = (side: SpawnPoint[]): string[] =>
    side.map((at) => `${at.x},${at.z}`).sort()
  expect(spots(forPlayers(1)[1])).toEqual(spots(forPlayers(2)[1]))
})

test('the campaign is ONE player, and ROAD is the map that proves it', () => {
  // The count the battle filters by is the number of PLAYERS, not the number
  // of sides it fields — and ROAD is where getting that wrong shows. Its five
  // scripted markers, the player's own squad, carry low byte 0x71: the only
  // player bit set is the first. Ask for two and every one of them goes, and
  // what is left is the enemy's two four-player markers — which, since no
  // surviving side carries the scripted bit, are promoted to OURS. Mission 2
  // opened as a lone pair of pigs with nobody to fight.
  const sides = (players: number): SpawnPoint[][] =>
    spawnTeams(pog('ROAD').filter((object) => existsForPlayers(object, players)))
  expect(sides(2).map((side) => side.length)).toEqual([2])
  expect(sides(1).map((side) => side.length)).toEqual([5, 3])

  // So the campaign fields at ONE, and that is what `fielded` hands the
  // battle. Five against three, ours first, and ours is the scripted side.
  expect(PLAYERS).toBe(1)
  const asPlayed = spawnTeams(fielded(pog('ROAD')))
  expect(asPlayed.map((side) => side.length)).toEqual([5, 3])
  expect(asPlayed[0].every((at) => at.player)).toBe(true)
  expect(asPlayed[1].some((at) => at.player)).toBe(false)
})

test('every campaign map fields two sides, and only the GEN sets field none', () => {
  // The survey ROAD's bug slipped through. It is the whole shipped list, read
  // from the files rather than from a battle, so it costs nothing to run and
  // it fails the moment a map stops fielding an opponent.
  const sides = (name: string): number[] =>
    spawnTeams(fielded(pog(name))).map((side) => side.length)

  for (const [position, id] of CAMPAIGN.entries()) {
    const name = MAP_NAMES[id]
    const fields = sides(name)
    if (name === 'CAMP') {
      // The training ground is one pig and no opponent, on purpose.
      expect(fields, name).toEqual([1])
      continue
    }
    expect(fields.length, `${name} (position ${position}) fields one side only`).toBeGreaterThan(1)
    expect(fields[0], `${name} fields nobody of ours`).toBeGreaterThan(0)
    expect(fields[1], `${name} fields nobody against us`).toBeGreaterThan(0)
  }

  // …and the six GEN sets are not maps at all: no markers, so nothing to
  // field, which is exactly why the battle refuses them.
  for (const name of MAP_NAMES.filter((one) => one.startsWith('GEN'))) {
    expect(sides(name), name).toEqual([])
  }
})

test('a marker carries the class, and the class picks the art', () => {
  const [first, second] = battleSides(pog('LIBERATE'), 2)

  // Names and classes agree, marker by marker — the class list from gtext
  // index 63: Grunt 0, Sapper 5, Sniper 9, Spy 10, Hero 14.
  expect(first.map((at) => at.marker)).toEqual(['SB_ME', 'LE_ME', 'GR_ME', 'GR_ME', 'GR_ME'])
  expect(first.map((at) => at.pigClass)).toEqual([10, 14, 0, 0, 0])
  expect(second.map((at) => at.marker)).toEqual(['SP_ME', 'SP_ME', 'HV_ME', 'SP_ME', 'SP_ME'])

  // Each class group has its own model in Chars/british.mad — and WHICH model
  // is `ClassToModel`, sixteen words at 0x4C2E50 read straight into the display
  // object at 0x440898 with no bounds check: `1 2 2 2 6 5 5 5 7 7 8 4 4 4 3 3`,
  // indexing the archive in FILE order (pcace, pcgru, pchvy, pcleg, pcmed,
  // pcsap, pcsab, pcsni, pcspy). So class 10 SPY is kind 8, `pcspy_me`, and
  // class 4 COMMANDO is kind 6, `pcsab_me`.
  //
  // This block used to say `pcsab_me` for the SPY and `pcspy_me` for the
  // SNIPER, off the old guess that read a marker's own suffix — `SB_ME` as
  // "saboteur". `cdd6c6e` corrected `three/soldiers.ts` against the exe and
  // left the spec behind (docs/history/pig.md: "SNIPER and SPY wore each
  // other's models"). The table is the authority; this is the spec catching up.
  expect(first.map((at) => classArt(at.pigClass))).toEqual([
    'pcspy_me',
    'pcleg_me',
    'pcgru_me',
    'pcgru_me',
    'pcgru_me'
  ])
  expect(second.map((at) => classArt(at.pigClass))).toEqual([
    'pcsni_me',
    'pcsni_me',
    'pchvy_me',
    'pcsni_me',
    'pcsni_me'
  ])
})

test('the battle fields the map’s own squads, dressed by class', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  // The training ground fields exactly what it carries: one side, one pig,
  // standing on its own marker. Nothing is invented to face it.
  const onCamp = await page.evaluate(() => window.pow!.debug!.squads())
  expect(onCamp.map((squad) => squad.pigs.length)).toEqual([1])
  const trainee = mapSpawns(pog('CAMP'))[0]
  expect(onCamp[0].pigs[0]).toMatchObject({
    art: 'pcgru_me',
    pigClass: trainee.pigClass,
    x: trainee.x,
    z: trainee.z
  })

  expect(await swapMap(page, 'LIBERATE')).toBe(true)
  const squads = await page.evaluate(() => window.pow!.debug!.squads())
  expect(squads.map((squad) => squad.pigs.length)).toEqual([5, 5])
  expect(squads[0].pigs.map((pig) => pig.art)).toEqual([
    'pcspy_me',
    'pcleg_me',
    'pcgru_me',
    'pcgru_me',
    'pcgru_me'
  ])

  // Every pig stands on the marker that named it — position and facing.
  const sides = battleSides(pog('LIBERATE'), 2)
  for (const [index, squad] of squads.entries()) {
    expect(squad.pigs.map((pig) => [pig.x, pig.z])).toEqual(
      sides[index].map((at) => [at.x, at.z])
    )
    expect(squad.pigs.map((pig) => pig.heading)).toEqual(sides[index].map((at) => at.heading))
  }

  expect(app.errors()).toEqual([])
  // Leave the app on the map the rest of the phase expects.
  expect(await swapMap(page, 'CAMP')).toBe(true)
})
