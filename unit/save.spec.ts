// PHASE 002 (domain) — the campaign's order, the roster between missions, and
// the save. Pure, no Electron, no installation.
//
// The tables are the exe's (`army/notes.md` in the disasm repo): the campaign
// order at 0x4D17F0 indexed by the save's own position byte, a roster of eight
// that is eight again before every mission, and DRAFT off `fetext` 0x113.

import { test, expect } from '@playwright/test'

import { CAMPAIGN, CAMPAIGN_LENGTH, MAP_NAMES, mapAt, mapId, missionNameIndex } from '../src/lib/game/missions'
import { RETURNING, SQUAD_SIZE, fall, newSquad, regroup, standing, standingCount, voiced } from '../src/lib/game/roster'
import {
  answerTraining,
  bankReplay,
  finishMission,
  foughtAt,
  gainedOver,
  isComplete,
  medalCount,
  medalsAt,
  medalsWon,
  missionReward,
  newGame,
  nextMap,
  parse,
  SAVE_VERSION,
  serialise,
  TrainingAnswer,
  type SaveGame,
  type SavedArmy
} from '../src/lib/game/save'
import { newArmySettings } from '../src/lib/game/armySettings'
import { Rotation, freshRotations, type VoiceRotations } from '../src/lib/game/voiceRotations'
import { LARD, drawEnemies, fillEnemies } from '../src/lib/game/enemies'
import { FIRST_LAP, SECOND_LAP } from '../src/lib/game/missionStep'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const squadOf = (): ReturnType<typeof newSquad> => newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 0)

test('the campaign is 26 missions, CAMP first and FINAL last', { tag: '@nodata' }, () => {
  expect(CAMPAIGN_LENGTH).toBe(26)
  expect(mapAt(0)).toBe('CAMP')
  expect(mapAt(1)).toBe('ESTU')
  expect(mapAt(CAMPAIGN_LENGTH - 1)).toBe('FINAL')
  expect(mapAt(CAMPAIGN_LENGTH)).toBeNull()
})

test('every campaign map appears once — 0..24 plus ESTU', { tag: '@nodata' }, () => {
  expect(new Set(CAMPAIGN).size).toBe(CAMPAIGN.length)
  for (let id = 0; id <= 24; id++) expect(CAMPAIGN).toContain(id)
  expect(CAMPAIGN).toContain(mapId('ESTU'))
  expect(MAP_NAMES).toHaveLength(59)
})

test('a mission name is gtext 11 + the map id, and only for the campaign', { tag: '@nodata' }, () => {
  // BOOT CAMP, which ui/titleCard.ts had hard-coded at 11 + 10 before the
  // campaign's order was read — CAMP's map id IS 10.
  expect(missionNameIndex('CAMP')).toBe(21)
  expect(missionNameIndex('FINAL')).toBe(35)
  // The first real mission's name overruns into the block after the 25.
  expect(missionNameIndex('ESTU')).toBe(36)
  // A skirmish arena is not in the campaign and has no card.
  expect(missionNameIndex('ARTGUN')).toBe(-1)
  expect(missionNameIndex('NOSUCHMAP')).toBe(-1)
})

test('a squad is eight, and it is eight again after a mission', { tag: '@nodata' }, () => {
  const squad = squadOf()
  expect(squad).toHaveLength(SQUAD_SIZE)
  expect(standingCount(squad)).toBe(SQUAD_SIZE)

  fall(squad, 3)
  fall(squad, 5)
  fall(squad, 0)
  expect(standingCount(squad)).toBe(5)

  const { squad: next, drafts, returned } = regroup(squad, 0, 0)
  expect(next).toHaveLength(SQUAD_SIZE)
  expect(standingCount(next)).toBe(SQUAD_SIZE)
  // Three went down and the last RETURNING of them get up — in slot order.
  expect(returned).toEqual([0, 5])
  expect(drafts).toBe(3 - RETURNING)
})

test('the fallen who stay down are replaced by the bottom of the bench, the DRAFT at the bottom', { tag: '@nodata' }, () => {
  const squad = squadOf()
  fall(squad, 3)
  fall(squad, 5)
  fall(squad, 0)
  const { squad: next } = regroup(squad, 0, 0)
  // JONES and SMITH were the last two down and kept their names and their
  // place; GINGER — slot 3, the first to fall — is gone for good, and the
  // fill swaps the DRAFT it recruits into that slot with slot 8 − 1
  // (exe: debrief/edit-squad.md § Compaction, 0x482833..0x48287C).
  expect(next.map((pig) => pig.name)).toEqual([
    'JONES', 'DEN', 'BASIL', 'PERCY', 'MONTY', 'SMITH', 'PONSONBY', 'DRAFT1'
  ])
  expect(next.every(standing)).toBe(true)
  // The identity a draft takes is one nobody in the squad is using.
  expect(new Set(next.map((pig) => pig.identity)).size).toBe(SQUAD_SIZE)
})

test('the drafts keep counting for the life of the campaign', { tag: '@nodata' }, () => {
  let squad = squadOf()
  let drafts = 0
  for (let mission = 0; mission < 3; mission++) {
    fall(squad, 0)
    fall(squad, 1)
    fall(squad, 2)
    ;({ squad, drafts } = regroup(squad, drafts, 0))
  }
  expect(drafts).toBe(3)
  // Each mission slot 0 is lost and the pig at the bottom steps into it
  // (exe: debrief/edit-squad.md § Compaction): DRAFT1 and DRAFT2 each came up
  // to the front line in turn, and DRAFT1 fell there.
  expect(squad.map((pig) => pig.name)).toEqual([
    'DRAFT2', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'DRAFT3'
  ])
})

test('a finished mission steps the campaign and regroups, in that order', { tag: '@nodata' }, () => {
  const save = newGame("TOMMY'S TROTTERS", 0, squadOf(), '2026-08-13T00:00:00.000Z')
  expect(save.position).toBe(0)
  expect(nextMap(save)).toBe('CAMP')

  const squad = save.squad
  fall(squad, 7)
  const after = finishMission(save, squad, 5, '2026-08-13T00:30:00.000Z')
  expect(after.position).toBe(1)
  expect(nextMap(after)).toBe('ESTU')
  // exe: the enemy is stamped by the debrief's accept (0x484F2E), and the
  // training ground shows no debrief (0x47E61F): its entry stays as drawn.
  expect(after.enemies).toEqual(save.enemies)
  expect(after.tokens).toBe(5)
  // One went down and one came back: the roster is untouched and nobody was
  // drafted.
  expect(after.drafts).toBe(0)
  expect(after.squad.map((pig) => pig.name)).toEqual(NAMES)
})

test('#706 a campaign won through with nobody down goes round to position 1, never past 25', { tag: '@nodata' }, () => {
  let save = newGame('TEAM', 0, squadOf(), '2026-08-13T00:00:00.000Z')
  for (let mission = 0; mission < CAMPAIGN_LENGTH; mission++) {
    expect(isComplete(save)).toBe(false)
    save = finishMission(save, save.squad, 0, '2026-08-13T00:00:00.000Z')
  }
  // exe: at 26 on the first lap with two or fewer fallen the lap byte becomes
  // 1 and the position 1 (0x450A23..0x450A3D, army/campaign-lap.md § 1).
  expect([save.position, save.lap]).toEqual([1, SECOND_LAP])
  expect(isComplete(save)).toBe(false)
  expect(nextMap(save)).toBe('ESTU')
})

test('#706 R6 FINAL won with three down stops the campaign at 26 for good', { tag: '@nodata' }, () => {
  const squad = squadOf()
  for (const slot of [0, 1, 2]) fall(squad, slot)
  const save = { ...newGame('TEAM', 0, squad, '2026-08-13T00:00:00.000Z'), position: CAMPAIGN_LENGTH - 1, tokens: 40 }
  const after = finishMission(save, squad, 55, '2026-08-13T00:00:00.000Z')
  // exe: three or more fallen on the first lap leave the position at 26 and
  // the lap byte 0 (0x450A2E, 0x450A63..0x450A6A); the points stay.
  expect([after.position, after.lap, after.tokens]).toEqual([CAMPAIGN_LENGTH, FIRST_LAP, 55])
  expect(isComplete(after)).toBe(true)
  expect(nextMap(after)).toBeNull()
})

test('a save goes out and comes back, and rubbish comes back as nothing', { tag: '@nodata' }, () => {
  const save = newGame("TOMMY'S TROTTERS", 3, squadOf(), '2026-08-13T00:00:00.000Z')
  expect(parse(serialise(save, newArmySettings()))).toEqual({ ...save, settings: newArmySettings() })

  expect(parse('')).toBeNull()
  expect(parse('null')).toBeNull()
  expect(parse('{"version":99}')).toBeNull()
  // A nation past Team Lard's 6 is no team's (`Team::SkinOf` clamps, 0x450919).
  expect(parse(serialise({ ...save, nation: LARD + 1 }, newArmySettings()))).toBeNull()
  expect(parse(serialise({ ...save, position: CAMPAIGN_LENGTH + 1 }, newArmySettings()))).toBeNull()
  expect(parse(serialise({ ...save, squad: save.squad.slice(1) }, newArmySettings()))).toBeNull()
})

test('#699 a Team Lard campaign goes out and comes back, its pigs\' faces and origins with it', { tag: '@nodata' }, () => {
  // exe: a team named MARDY PIGS is nation 6 (0x4826A6) and its pigs carry
  // their rows' faces and nations (0x48263C, 0x48264C; frontend/mardy-pigs.md).
  const squad = squadOf().map((pig, slot) => ({ ...pig, face: slot % 2, origin: slot % 6 }))
  const save = newGame('TEAM LARD', LARD, squad, '2026-12-20T00:00:00.000Z')
  expect(parse(serialise(save, newArmySettings()))).toEqual({ ...save, settings: newArmySettings() })
})

test('#699 a v6 save migrates: every pig\'s face is its identity, its origin the nation', { tag: '@nodata' }, () => {
  // exe: a nation's row is `{k, k, k, nation}` (0x4D3040), the only rows a v6
  // build could field (frontend/mardy-pigs.md § The pigs).
  const save = {
    ...newGame('OLD SIX', 3, newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 3), '2026-12-20T00:00:00.000Z'),
    position: 2,
    fought: [[], [{ name: 'DEN', identity: 2, face: 2, origin: 3, rank: 0 }]]
  }
  const v6 = JSON.parse(serialise(save, newArmySettings())) as {
    version: number
    squad: { face?: number; origin?: number }[]
    fought: { face?: number; origin?: number }[][]
  }
  v6.version = 6
  for (const pig of [...v6.squad, ...v6.fought.flat()]) {
    delete pig.face
    delete pig.origin
  }
  const read = reread(JSON.stringify(v6))
  // …and on to v8, which stamps the paid win behind it, ESTU's (see the v7 test).
  const stamped = save.enemies.map((enemy, position) => (position === 1 ? 3 : enemy))
  expect(read).toEqual({ ...save, enemies: stamped, settings: newArmySettings() })
  expect(read.version).toBe(SAVE_VERSION)
})

test('#706 a v7 save migrates: first lap, no pig with an order of death, its paid wins stamped', { tag: '@nodata' }, () => {
  const save = { ...newGame('OLD SEVEN', 2, newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 2), '2026-12-21T00:00:00.000Z'), position: 4 }
  const v7 = JSON.parse(serialise(save, newArmySettings())) as { version: number; lap?: number; squad: { deathOrder?: number }[] }
  v7.version = 7
  delete v7.lap
  for (const pig of v7.squad) delete pig.deathOrder
  const read = reread(JSON.stringify(v7))
  // exe: Team::Create zeroes the lap byte (0x4826E6) and Pig::Init writes -1
  // into the order of death (0x48224C); a paid win stamps the player's own
  // nation over the position's enemy (0x484F2E, army/campaign-lap.md § 4),
  // and the training ground, position 0, shows no debrief (0x47E61F).
  expect(read.lap).toBe(FIRST_LAP)
  expect(read.squad.map((pig) => pig.deathOrder)).toEqual(Array(SQUAD_SIZE).fill(-1))
  expect(read.enemies.slice(0, 5)).toEqual([save.enemies[0], 2, 2, 2, save.enemies[4]])
  expect(read.enemies.slice(5)).toEqual(save.enemies.slice(5))
  expect(read.version).toBe(SAVE_VERSION)
})

test('#706 a lap byte past 2 is no save at all', { tag: '@nodata' }, () => {
  const save = newGame('TEAM', 0, squadOf(), '2026-12-21T00:00:00.000Z')
  // exe: the byte only ever holds 0, 1 or 2 (0x450A3A, 0x450A78).
  expect(parse(serialise({ ...save, lap: 2 }, newArmySettings()))).not.toBeNull()
  expect(parse(serialise({ ...save, lap: 3 }, newArmySettings()))).toBeNull()
})

test('#699 a draft takes its identity as its face and the team\'s nation as its origin', { tag: '@nodata' }, () => {
  const squad = newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 2)
  fall(squad, 0)
  fall(squad, 1)
  fall(squad, 2)
  const { squad: next } = regroup(squad, 0, 2)
  // exe: `Recruit` 0x482720 runs the name roller (0x482765), whose row of an
  // ordinary nation is `{k, k, k, nation}` (0x4D3040).
  const draft = next[SQUAD_SIZE - 1]
  expect(draft.name).toBe('DRAFT1')
  expect([draft.face, draft.origin]).toEqual([draft.identity, 2])
})

test('a save from before the tutorial question answers "not played"', { tag: '@nodata' }, () => {
  const save = newGame('OLD GUARD', 0, squadOf(), '2026-08-13T00:00:00.000Z')
  const aged = JSON.parse(serialise(save, newArmySettings())) as Record<string, unknown>
  delete aged.tutorial
  expect(parse(JSON.stringify(aged))).toEqual({ ...save, tutorial: false, settings: newArmySettings() })
})

test('the award is the debrief adder: finish, five through, fifths - CAMP pays zero', { tag: '@nodata' }, () => {
  const won = (position: number, losses: number, specials: number[] = []): number =>
    missionReward(position, medalsWon(position, losses, specials))
  // The training ground never sees the debrief (0x47E61F sends map 10 to
  // EndOfMission direct), and pays nothing - it earns no medal to pay for.
  expect(won(0, 0)).toBe(0)
  expect(medalCount(medalsWon(0, 0, []))).toBe(0)
  // An ordinary win: one for the level, one more with all five through.
  expect(won(2, 0)).toBe(2)
  expect(won(2, 1)).toBe(1)
  // Every fifth position pays five on top - 5, 10, 15, 20, 25.
  expect(won(5, 0)).toBe(7)
  expect(won(10, 3)).toBe(6)
  // FINAL (position 25) forgives two down, and is itself a fifth.
  expect(won(25, 2)).toBe(7)
  expect(won(25, 3)).toBe(6)
  // The hidden bonuses are the PROPOINTs actually picked up, and the same
  // one twice over is one medal.
  expect(won(2, 0, [11, 12, 13])).toBe(5)
  expect(won(2, 0, [11, 11])).toBe(3)
})

test('the enemies are drawn at birth: balanced, never you, LARD last', { tag: '@nodata' }, () => {
  // A seeded LCG, so the roll is the same every run — lib/game takes chance
  // as a port and never reaches for Math.random itself.
  let seed = 1
  const rand = (): number => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
  for (let own = 0; own < 6; own++) {
    const enemies = drawEnemies(own, rand)
    expect(enemies).toHaveLength(26)
    // The training ground carries the launcher's own fallback.
    expect(enemies[0]).toBe((own + 1) % 6)
    // FINAL is always Team Lard.
    expect(enemies[25]).toBe(LARD)
    // Positions 1..24: never the player's own nation, never LARD, and the
    // balance holds — the roll gives five of each of the five others over
    // 1..25 and FINAL's overwrite takes one back, so four or five each.
    const middle = enemies.slice(1, 25)
    expect(middle).toHaveLength(24)
    expect(middle).not.toContain(own)
    expect(middle).not.toContain(LARD)
    for (let nation = 0; nation < 6; nation++) {
      if (nation === own) continue
      const count = middle.filter((enemy) => enemy === nation).length
      expect(count).toBeGreaterThanOrEqual(4)
      expect(count).toBeLessThanOrEqual(5)
    }
  }
})

test('a save with a SHORT enemy table is repaired at the door', { tag: '@nodata' }, () => {
  // This is where it has to happen. A campaign begun before the enemies were
  // drawn at birth saved `enemies: []`, the checks let it through — `every`
  // over nothing is true — and the pig map then read nation 7 for all 25
  // territories, the exe's brown "nobody". Play saw the map in one colour and
  // asked the right question: how can a SAVE break a screen? It could because
  // a file was allowed past the parser describing a campaign that cannot
  // exist, so no guard downstream is the answer — this is.
  const save = newGame('OLD GUARD', 0, squadOf(), '2026-08-13T00:00:00.000Z')
  const aged = JSON.parse(serialise(save, newArmySettings())) as Record<string, unknown>
  aged.enemies = []
  const read = parse(JSON.stringify(aged))
  expect(read).not.toBeNull()
  expect(read!.enemies).toHaveLength(26)
  expect(read!.enemies.slice(1, 25).every((nation) => nation !== 0)).toBe(true)

  // Seeded from the save itself, so the SAME file reads the same enemies
  // every time it is opened — a repair a player cannot re-roll by reloading.
  expect(parse(JSON.stringify(aged))!.enemies).toEqual(read!.enemies)

  // A table already whole is left exactly as it was: those entries are the
  // nations already fought.
  const played = { ...save, enemies: save.enemies.slice() }
  played.enemies[0] = 4
  expect(parse(serialise(played, newArmySettings()))!.enemies).toEqual(played.enemies)
})

test('the table is filled where it is short, and kept where it is not', { tag: '@nodata' }, () => {
  // An EMPTY table is what a save written between "the campaign gets its
  // spine" and "the enemies are drawn at birth" carries, and it PARSES — an
  // empty array passes every test in `parse` — so the pig map painted all 25
  // territories nation 7, the brown "none". Play saw the map in one colour.
  // A CYCLING source, never a constant one: `drawEnemies` rejects a nation
  // until the counts allow it, so a rand that always answers the same number
  // spins for ever (this spec hung the run once, learning that).
  let tick = 0
  const rand = (): number => ((tick = (tick * 7 + 3) % 97), tick / 97)

  const filled = fillEnemies(0, [], rand)
  expect(filled).toHaveLength(26)
  expect(filled.slice(1, 25).every((nation) => nation !== 0)).toBe(true)

  // What the table already says is HISTORY — the nations already fought —
  // and the repair keeps every one of them.
  const partial = [3, 3, 4, 5]
  expect(fillEnemies(0, partial, rand).slice(0, 4)).toEqual(partial)

  // A whole table is handed straight back, the same array, so nothing is
  // redrawn and nothing is written.
  const whole = drawEnemies(2, rand)
  expect(fillEnemies(2, whole, rand)).toBe(whole)
})



test('a medal is tied to WHAT it was for, and a replay fetches the missing one', { tag: '@nodata' }, () => {
  let save = newGame('PIGS', 0, squadOf(), '2026-08-26T00:00:00Z')
  save = { ...save, position: 3, tokens: 10 }

  // A first run that FINISHES but loses a pig, taking one of the level's
  // pickups: two medals, and the survival one is not among them.
  const first = medalsWon(3, 1, [77])
  const won = finishMission(save, save.squad, 12, '2026-08-26T00:01:00Z', first)
  expect(medalsAt(won, 3)).toEqual({ completed: true, survived: false, specials: [77] })
  expect(medalCount(medalsAt(won, 3))).toBe(2)
  expect(won.position).toBe(4)

  // THE POINT OF THE SHAPE. A replay that finishes clean but never touches
  // the pickup earns two medals again - and a COUNT would have paid nothing,
  // 2 against 2. What is new is the SURVIVAL one, and it pays exactly that.
  const clean = medalsWon(3, 0, [])
  expect(medalCount(clean)).toBe(2)
  expect(gainedOver(medalsAt(won, 3), clean)).toBe(1)
  const banked = bankReplay(won, 3, clean, '2026-08-26T00:02:00Z')!
  expect(banked).not.toBeNull()
  expect(banked.tokens).toBe(won.tokens + 1)
  // …and the record now holds all three, the pickup from the first run
  // included: a replay never takes a medal away.
  expect(medalsAt(banked, 3)).toEqual({ completed: true, survived: true, specials: [77] })

  // Another pickup on the same level is another medal.
  const second = bankReplay(banked, 3, medalsWon(3, 1, [78]), '2026-08-26T00:03:00Z')!
  expect(medalsAt(second, 3)!.specials).toEqual([77, 78])
  expect(second.tokens).toBe(banked.tokens + 1)

  // A run that earns nothing the record lacks banks nothing at all - the
  // same pickup twice over included.
  expect(bankReplay(second, 3, medalsWon(3, 0, [77]), '2026-08-26T00:04:00Z')).toBeNull()
  expect(bankReplay(second, 3, medalsWon(3, 1, []), '2026-08-26T00:04:00Z')).toBeNull()
})

test('a save from before the medals is read as holding NONE', { tag: '@nodata' }, () => {
  const save = newGame('PIGS', 0, squadOf(), '2026-08-26T00:00:00Z')
  const old = JSON.parse(serialise({ ...save, position: 3 }, newArmySettings()))
  delete old.medals
  const read = parse(JSON.stringify(old))!
  // Nothing is counted back up from the old `best` number: which medal a
  // token stood for is exactly what that number threw away (`[play]`).
  expect(read.medals).toEqual([])
  expect(medalsAt(read, 1)).toBeNull()
  // A malformed row reads as no record and costs no other row.
  const holed = JSON.parse(serialise({ ...save, position: 3 }, newArmySettings()))
  holed.medals = [null, { completed: true, survived: true, specials: [4, 4, 2] }, 'nonsense']
  const mixed = parse(JSON.stringify(holed))!
  expect(medalsAt(mixed, 1)).toEqual({ completed: true, survived: true, specials: [2, 4] })
  expect(medalsAt(mixed, 0)).toBeNull()
  expect(medalsAt(mixed, 2)).toBeNull()
})

test('finishMission records WHO fought, with the ranks they wore', { tag: '@nodata' }, () => {
  let save = newGame('PIGS', 0, squadOf(), '2026-08-26T00:00:00Z')
  // ESTU fields three; the second wears a rank the roster may later outgrow.
  save = { ...save, position: 1 }
  save.squad[1].rank = 5
  const squad = save.squad.map((pig) => ({ ...pig }))
  fall(squad, 2)
  const won = finishMission(save, squad, 0, '2026-08-26T00:01:00Z')
  // The record is the FIELDED three as the battle left them — the fallen one
  // included, because it fought — and it survives the pig's own promotion.
  expect(foughtAt(won, 1)).toEqual([
    { name: 'JONES', identity: 8, face: 8, origin: 0, rank: 0 },
    { name: 'DEN', identity: 2, face: 2, origin: 0, rank: 5 },
    { name: 'BASIL', identity: 4, face: 4, origin: 0, rank: 0 }
  ])
  // A position never finished has no record to field.
  expect(foughtAt(won, 2)).toBeNull()
  // …and the record reads the same off a round trip through the file.
  expect(foughtAt(parse(serialise(won, newArmySettings()))!, 1)).toEqual(foughtAt(won, 1))
})

test('a save from before `fought` gets NOTHING invented', { tag: '@nodata' }, () => {
  const save = newGame('PIGS', 0, squadOf(), '2026-08-26T00:00:00Z')
  const old = JSON.parse(serialise({ ...save, position: 3 }, newArmySettings()))
  delete old.fought
  const read = parse(JSON.stringify(old))!
  // The record is READ, never worked out: the live roster is a different
  // squad the moment anyone dies, so a position with no record simply has
  // none, and MISSION SELECT locks that row (`[play]`, 2026-08-26).
  expect(read.fought).toEqual([])
  expect(foughtAt(read, 1)).toBeNull()
  expect(foughtAt(read, 2)).toBeNull()
  // Rubbish in a row reads the same as absent, and costs no other row.
  const holed = JSON.parse(serialise({ ...save, position: 3 }, newArmySettings()))
  holed.fought = [null, [{ name: 'JONES', identity: 8, face: 8, origin: 0, rank: 2 }], ['nonsense']]
  const mixed = parse(JSON.stringify(holed))!
  expect(foughtAt(mixed, 1)).toEqual([{ name: 'JONES', identity: 8, face: 8, origin: 0, rank: 2 }])
  expect(foughtAt(mixed, 0)).toBeNull()
  expect(foughtAt(mixed, 2)).toBeNull()
})

// THE VOICE ROTATIONS ride the save. The exe keeps each pig's three counters
// on its roster slot — `[slot+4]` the turn's, `[slot+5]` the attack's,
// `[slot+6]` the death's (`speech/pigs.md`, `army/notes.md`) — and its save
// is that record written whole (0x42C414, 0x2A8 bytes), so a campaign pig's
// place in its lines outlives the mission.

/** Where a battle might leave a pig: two turns, five shots, no death. */
const SPOKEN: VoiceRotations = { [Rotation.Turn]: 0, [Rotation.Fire]: 5, [Rotation.Death]: 0 }

/** A file read back that must be a save. */
const reread = (text: string): SavedArmy => {
  const save = parse(text)
  if (!save) throw new Error('the file did not read back as a save')
  return save
}

test("a save carries every pig's voice rotations through a write and a read", { tag: '@nodata' }, () => {
  const save = newGame('CHATTY', 0, squadOf(), '2026-12-08T00:00:00.000Z')
  // A fresh pig has said nothing: `Pig::Init` zeroes the three bytes
  // (0x482221..0x482227) for the eight a team is born with (0x4826B5).
  for (const pig of save.squad) expect(pig.rotations).toEqual(freshRotations())
  const spoken = { ...save, squad: voiced(save.squad, [SPOKEN, { ...SPOKEN, [Rotation.Turn]: 1 }]) }
  const read = reread(serialise(spoken, newArmySettings()))
  expect(read).toEqual({ ...spoken, settings: newArmySettings() })
  expect(read.version).toBe(SAVE_VERSION)
  expect(read.squad[0].rotations).toEqual(SPOKEN)
  expect(read.squad[1].rotations).toEqual({ ...SPOKEN, [Rotation.Turn]: 1 })
  // The pigs nobody fielded keep where they stood.
  expect(read.squad[2].rotations).toEqual(freshRotations())
})

test('a rotation out of its range is no save at all', { tag: '@nodata' }, () => {
  const save = newGame('CHATTY', 0, squadOf(), '2026-12-08T00:00:00.000Z')
  const withLines = (rotations: VoiceRotations): string =>
    serialise({ ...save, squad: voiced(save.squad, [rotations]) }, newArmySettings())
  // The attack's and the death's wrap past 11 (0x4694b1, 0x46f95c); the
  // turn's above 1 (0x472580..0x472589). One past each is no counter the exe
  // can hold.
  expect(parse(withLines({ ...SPOKEN, [Rotation.Fire]: 11 }))).not.toBeNull()
  expect(parse(withLines({ ...SPOKEN, [Rotation.Fire]: 12 }))).toBeNull()
  expect(parse(withLines({ ...SPOKEN, [Rotation.Death]: 12 }))).toBeNull()
  expect(parse(withLines({ ...SPOKEN, [Rotation.Turn]: 2 }))).toBeNull()
  expect(parse(withLines({ ...SPOKEN, [Rotation.Turn]: -1 }))).toBeNull()
})

test('a v2 save migrates: same campaign, every pig starting its lines fresh', { tag: '@nodata' }, () => {
  // Its pigs' names are the army's own, so their origin is its nation 2.
  const save = newGame('OLD GUARD', 2, newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 2), '2026-08-13T00:00:00.000Z')
  // The v2 shape: the version, no settings, no word of a career, and pigs with
  // no rotations at all.
  const old = JSON.parse(serialise(save, newArmySettings())) as {
    version: number
    settings?: unknown
    careerChosen?: unknown
    squad: Record<string, unknown>[]
  }
  old.version = 2
  delete old.settings
  delete old.careerChosen
  for (const pig of old.squad) delete pig.rotations
  const read = reread(JSON.stringify(old))
  // A v2 build kept no rotations and opened every mission on each pig's
  // first lines, so nought is what the file's pigs had said.
  expect(read).toEqual({ ...save, settings: newArmySettings() })
  expect(read.version).toBe(SAVE_VERSION)
  // …and the version before that still has no way up.
  expect(parse(JSON.stringify({ ...old, version: 1 }))).toBeNull()
})

/** A save as a v3 build wrote it: no settings, no word of a career chosen. */
const asV3 = (save: SaveGame): string => {
  const old = JSON.parse(serialise(save, newArmySettings())) as Partial<SavedArmy>
  old.version = 3
  delete old.settings
  delete old.careerChosen
  return JSON.stringify(old)
}

test('#91 a v3 save migrates: a career was chosen where a pig wears one', { tag: '@nodata' }, () => {
  // exe: frontend/help-box.md § The hint - the team's bit is "has ever chosen
  // a career" (0x42C63F..0x42C644), and a career's choice is a grunt's only
  // way out of class 0 (army/notes.md), so a rank above it is the bit's proof.
  const grunts = newGame('GRUNTS', 0, squadOf(), '2026-08-13T00:00:00.000Z')
  expect(reread(asV3(grunts))).toEqual({ ...grunts, settings: newArmySettings() })
  expect(reread(asV3(grunts)).careerChosen).toBe(false)

  const sapper = { ...grunts, squad: grunts.squad.map((pig, slot) => (slot === 4 ? { ...pig, rank: 5 } : pig)) }
  expect(reread(asV3(sapper)).careerChosen).toBe(true)

  // The sapper has died since and a mission's record still names its class.
  const lost = { ...grunts, position: 2, fought: [[], [{ name: 'DEN', identity: 2, face: 2, origin: 0, rank: 5 }]] }
  expect(reread(asV3(lost)).careerChosen).toBe(true)
  const plain = { ...grunts, position: 2, fought: [[], [{ name: 'DEN', identity: 2, face: 2, origin: 0, rank: 0 }]] }
  expect(reread(asV3(plain)).careerChosen).toBe(false)
})

test('#91 a career chosen goes through a write and a read, and is a yes or a no', { tag: '@nodata' }, () => {
  const save = newGame('CHOOSY', 0, squadOf(), '2026-12-20T00:00:00.000Z')
  // exe: 0x4822B5 - a new team is born without it.
  expect(save.careerChosen).toBe(false)
  expect(reread(serialise(save, newArmySettings())).careerChosen).toBe(false)
  expect(reread(serialise({ ...save, careerChosen: true }, newArmySettings())).careerChosen).toBe(true)
  const { careerChosen, ...without } = reread(serialise(save, newArmySettings()))
  expect(careerChosen).toBe(false)
  expect(parse(JSON.stringify(without))).toBeNull()
})

test("a won mission puts each fielded pig's rotations on the roster, by slot", { tag: '@nodata' }, () => {
  const save = newGame('CHATTY', 0, squadOf(), '2026-12-08T00:00:00.000Z')
  const after = finishMission(save, voiced(save.squad, [SPOKEN]), 0, '2026-12-08T00:30:00.000Z')
  expect(after.squad[0].rotations).toEqual(SPOKEN)
  expect(reread(serialise(after, newArmySettings())).squad[0].rotations).toEqual(SPOKEN)
})

test('a pig that gets up keeps its rotations; a DRAFT starts fresh', { tag: '@nodata' }, () => {
  // Slots 0 and 1 fielded and spoke; slot 0 then fell first of three, so it
  // stays down, and slot 1 was among the last two, so it gets up.
  const squad = voiced(squadOf(), [SPOKEN, { ...SPOKEN, [Rotation.Death]: 1 }])
  fall(squad, 0)
  fall(squad, 1)
  fall(squad, 2)
  const { squad: next } = regroup(squad, 0, 0)
  // DEN came back with everything it had — the slot is the record, and the
  // swap that packs the survivors moves all 64 bytes of it (0x482852).
  expect(next.find((pig) => pig.name === 'DEN')).toMatchObject({
    rotations: { ...SPOKEN, [Rotation.Death]: 1 }
  })
  // The draft in JONES's place is `Recruit`, which builds it off `Pig::Init`
  // (0x48273B) and its zeroes.
  expect(next.find((pig) => pig.name === 'DRAFT1')).toMatchObject({ rotations: freshRotations() })
})

// PLAY TRAINING MISSION?, record 39 (issue #109). Both answers go on to the
// one launch, record 22; what the launch opens is what the save then says.
const ASKED_AT = '2026-12-09T00:00:00.000Z'
const ANSWERED_AT = '2026-12-09T00:01:00.000Z'

test('YES on PLAY TRAINING MISSION? launches the training ground', { tag: '@nodata' }, () => {
  const save = newGame('RECRUITS', 0, squadOf(), ASKED_AT)
  const after = answerTraining(save, TrainingAnswer.Yes, ANSWERED_AT)
  // exe: frontend/confirm-box.md, record 39's YES is action 1 to record 22,
  // the launch, and nothing moves the position byte — position 0 is CAMP.
  expect(after.position).toBe(0)
  expect(nextMap(after)).toBe('CAMP')
  // Nothing changed, so nothing is written: the very same save comes back.
  expect(after).toBe(save)
})

test('NO on PLAY TRAINING MISSION? launches the mission after it, not the squad', { tag: '@nodata' }, () => {
  const save = newGame('RECRUITS', 0, squadOf(), ASKED_AT)
  const after = answerTraining(save, TrainingAnswer.No, ANSWERED_AT)
  // exe: frontend/confirm-box.md, 0x42C37E — NO writes the position byte to 1
  // and takes the same navigation to record 22 YES takes: the launch opens
  // position 1, ESTU (the campaign order, 0x4D17F0), and never the squad.
  expect(after.position).toBe(1)
  expect(nextMap(after)).toBe('ESTU')
  // Skipped is not finished: the tutorial flag stays down, the squad and the
  // tokens are the ones the question found.
  expect(after.tutorial).toBe(false)
  expect(after.squad).toEqual(save.squad)
  expect(after.tokens).toBe(save.tokens)
  expect(after.savedAt).toBe(ANSWERED_AT)
})

test('the training question only ever moves position 0', { tag: '@nodata' }, () => {
  // exe: frontend/confirm-box.md, 0x42C10E — START MISSION asks record 39 only
  // while the position byte is 0, so an answer never meets another position.
  const later = { ...newGame('VETERANS', 0, squadOf(), ASKED_AT), position: 5 }
  expect(answerTraining(later, TrainingAnswer.No, ANSWERED_AT)).toBe(later)
})
