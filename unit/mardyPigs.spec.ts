// MARDY PIGS, the team name that makes the team Team Lard
// (src/lib/game/mardyPigs.ts; issue #699). Every value asserted is the exe's,
// cited beside it: `frontend/mardy-pigs.md` in the disasm repo, and the
// routines it reads (the compare 0x42B1F0, `Team::Create` 0x482660, the name
// roller 0x482520, the enemy draw 0x482940).

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { wearerOf } from '../src/lib/game/face/art'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { finalArmy } from '../src/lib/game/finalArmy'
import { LARD_ROWS, rollTeam } from '../src/lib/game/nameRoll'
import type { NameRow } from '../src/lib/game/nameRoll'
import { LARD_TEAM_TEXT, MARDY_PIGS_TEXT, lardNameText, mardyCampaign, mardySide } from '../src/lib/game/mardyPigs'
import type { LardWords } from '../src/lib/game/mardyPigs'
import { afterSkirmish, changeTeam, newSides, openSide, renameSetUpPig, renameSide } from '../src/lib/game/multiPlayerSetup'
import type { SetUpSide } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { mapSquads } from '../src/lib/game/muster'
import { LARD, SKIN_ARCHIVES, SKIN_HATS, skinOf } from '../src/lib/game/nations'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { newSquad } from '../src/lib/game/roster'
import { newGame } from '../src/lib/game/save'
import type { SaveGame } from '../src/lib/game/save'
import type { Team } from '../src/lib/game/teams'
import { freshRotations } from '../src/lib/game/voiceRotations'

/** fetext 227..246, Team Lard's twenty names in row order
 * (`frontend/mardy-pigs.py`'s table). */
const LARD_NAMES = [
  'SIMON', 'TAPPER', 'JOHN', 'ANDY', 'MARK', 'JAKE', 'MARTYN', 'IZZY', 'RICKI', 'DOLLY',
  'FIL', 'ADE', 'SHORTY', 'BEN', 'BADDERS', 'PHILIP', 'JIM', 'PAUL', 'JAMES', 'SWEETY'
]

const WORDS: LardWords = {
  mardy: 'MARDY PIGS',
  team: 'TEAM LARD',
  nameOf: (row: NameRow) => LARD_NAMES[row.name]
}

const BRITISH = ['NOBBY', 'GINGER', 'DEN', 'MONTY', 'BASIL', 'PONSONBY', 'PERCY', 'SMITH', 'JONES']
const NOW = '2026-12-20T00:00:00.000Z'
const SEEDS = Array.from({ length: 100 }, (_, seed) => seed)
const GRUNT = 0
const BRITISH_NATION = 0

/** A new British campaign under `name`, as NEW GAME makes it. */
const campaignAs = (name: SaveGame['name']): SaveGame =>
  newGame(name, BRITISH_NATION, newSquad(BRITISH.slice(0, 8), [0, 1, 2, 3, 4, 5, 6, 7], BRITISH_NATION), NOW)

/** …and one that has been played a while: points, a career, drafts, a medal. */
const playedAs = (name: SaveGame['name']): SaveGame => ({
  ...campaignAs(name),
  position: 7,
  tokens: 12,
  careerChosen: true,
  drafts: 3,
  tutorial: true,
  squad: campaignAs(name).squad.map((pig) => ({ ...pig, rank: 5, missions: 4, score: 9 }))
})

test('the words: MARDY PIGS is fetext 749, TEAM LARD 226, the names 227..246', { tag: '@nodata' }, () => {
  // exe: `push 0x2ED` at 0x42B268.
  expect(MARDY_PIGS_TEXT).toBe(749)
  // exe: `Team::Create` names the team fetext 0xA6 + 10·nation (0x48266D).
  expect(LARD_TEAM_TEXT).toBe(226)
  // exe: the roller's base 0xE3 for a nation of 6 or more (0x482604), plus
  // `[row+0]`, the row's own index (0x4D33A0).
  expect(LARD_ROWS.map(lardNameText)).toEqual(Array.from({ length: 20 }, (_, row) => 227 + row))
})

test("the twenty rows' faces: the portrait [row+4], not the identity", { tag: '@nodata' }, () => {
  // exe: 0x4D33A0, `[row+4]` — 0..8 twice, then 0 and 1 (frontend/mardy-pigs.md
  // § The pigs); it agrees with the identity `[row+8]` on rows 2, 6, 7, 17 only.
  expect(LARD_ROWS.map((row) => row.face)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1])
  const agree = LARD_ROWS.flatMap((row, at) => (row.face === row.identity ? [at] : []))
  expect(agree).toEqual([2, 6, 7, 17])
})

test('R1: a campaign named MARDY PIGS becomes TEAM LARD, eight Grunts at boot camp', { tag: '@nodata' }, () => {
  for (const seed of SEEDS) {
    const lard = mardyCampaign(playedAs('MARDY PIGS'), WORDS, seeded(seed), NOW)
    // exe: the name fetext 226 over `+0x270` (0x482668..0x4826A2), the
    // nation 6 (`Team::SetNation(6)`, 0x4826A6).
    expect(lard.name).toBe('TEAM LARD')
    expect(lard.nation).toBe(LARD)
    // exe: eight slots made anew, each a Grunt with no record
    // (0x4826B2..0x4826CF: `Pig::Init(0)`, class `+0x01` = 0 at 0x4826C2).
    expect(lard.squad).toHaveLength(8)
    for (const pig of lard.squad) {
      expect(pig.rank).toBe(GRUNT)
      expect(pig.missions).toBe(0)
      expect(pig.score).toBe(0)
      expect(pig.fell).toBe(-1)
      expect(pig.lossMark).toBe(false)
      // exe: each slot one of the twenty rows (`rand() % 20` at 0x4825AE),
      // name, face, identity and language its row's (0x482604..0x48264C).
      const row = LARD_ROWS[LARD_NAMES.indexOf(pig.name)]
      expect(row).toBeDefined()
      expect(pig.face).toBe(row.face)
      expect(pig.identity).toBe(row.identity)
      expect(pig.origin).toBe(row.nation)
    }
    // exe: no identity twice — eight voices of the nine (0x4825BB..0x4825C3).
    expect(new Set(lard.squad.map((pig) => pig.identity)).size).toBe(8)
    // exe: back to boot camp (`+0x53` = 0), no points (`+0x50` = 0), no
    // career chosen (`+0x04` = 0), no drafts (`+0x28F` = 0)
    // (0x4826D3..0x4826F2).
    expect(lard.position).toBe(0)
    expect(lard.tokens).toBe(0)
    expect(lard.careerChosen).toBe(false)
    expect(lard.drafts).toBe(0)
  }
})

test('R1: the roll counts the old team\'s identities in the slots not yet rolled', { tag: '@nodata' }, () => {
  // exe: `Team::Create` runs the roller slot by slot, so slots 1..7 still hold
  // the old team's identities when slot 0 is rolled (0x482557..0x482579):
  // with the old eight 0..7, slot 0 may only take identity 0 or 8
  // (frontend/mardy-pigs.md, "A quirk of the order").
  const firsts = new Set(SEEDS.map((seed) => rollTeam(LARD, [0, 1, 2, 3, 4, 5, 6, 7], seeded(seed))[0].identity))
  expect([...firsts].sort()).toEqual([0, 8])
})

test('R2: the campaign is drawn again: boot camp against the French, then all six nations, FINAL Lard', { tag: '@nodata' }, () => {
  const old = new Set<number>()
  for (const seed of SEEDS) {
    const lard = mardyCampaign(campaignAs('MARDY PIGS'), WORDS, seeded(seed), NOW)
    // exe: the launch takes `(nation + 1) % 6` on boot camp (0x41A409..0x41A41A):
    // 7 % 6 = 1, the French.
    expect(lard.enemies[0]).toBe(1)
    // exe: 0x482940 refuses a draw only while the nation's count is past the
    // round or it is the team's nation (0x482976..0x482988); with nation 6 the
    // second never holds, so the 25 are drawn from all six nations, none more
    // than five times, and the first round's five all differ…
    const drawn = lard.enemies.slice(1, 26 - 1)
    expect(new Set(lard.enemies.slice(1, 6)).size).toBe(5)
    for (let nation = 0; nation < LARD; nation++) {
      expect(drawn.filter((one) => one === nation).length).toBeLessThanOrEqual(5)
    }
    expect(drawn.every((nation) => nation >= 0 && nation < LARD)).toBe(true)
    // …and FINAL is forced to Team Lard (0x4829B7..0x4829BD).
    expect(lard.enemies[25]).toBe(LARD)
    for (const nation of lard.enemies.slice(1, 25)) if (nation === BRITISH_NATION) old.add(seed)
  }
  // The old nation is among them, where a British team never meets the British.
  expect(old.size).toBeGreaterThan(0)
})

test("R2: FINAL against a Team Lard player rewrites six slots with all six nations' ACEs", { tag: '@nodata' }, () => {
  const rolled = Array.from({ length: 8 }, (_, slot) => ({ name: `L${slot}`, nation: LARD, origin: 0, voice: slot + 1 }))
  const names = { izzy: 'IZZY', aces: ['SAINT NICK', 'LE RENARD', 'BIG-MAT', 'YAKOBSKI', 'TAPAZUKI', 'HERR GUERIN'] }
  const army = finalArmy(rolled, LARD, names)
  // exe: slot 0 IZZY, then nation n's ACE in the next slot for every n not the
  // player's (0x41A5DE..0x41A629): with the player Lard nothing is skipped.
  expect(army.map((slot) => slot.name)).toEqual(['IZZY', ...names.aces, 'L7'])
  expect(army.slice(1, 7).map((slot) => slot.nation)).toEqual([0, 1, 2, 3, 4, 5])
})

/** A campaign spawn marker: `side` a flag bit, the player's field 28 bit 0. */
const marker = (side: number, player: boolean, x: number): MapObject => {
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
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

const TEAMS: Team[] = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
}))

test('R3: in battle the Team Lard squad wears skin 6 and speaks its rows', { tag: '@nodata' }, () => {
  const lard = mardyCampaign(campaignAs('MARDY PIGS'), WORDS, seeded(3), NOW)
  const objects = [marker(0, true, 1), marker(0, true, 2), marker(0, true, 3), marker(5, false, 4)]
  const own = {
    name: lard.name,
    pigs: lard.squad.slice(0, 3).map((pig) => ({
      name: pig.name,
      pigClass: pig.rank,
      rotations: freshRotations(),
      identity: pig.identity,
      origin: pig.origin
    }))
  }
  const [ours] = mapSquads(objects, TEAMS, [lard.nation, 1], own)
  // exe: the team's nation 6 is skin 6 (`Team::SkinOf`, 0x4508E0) for every
  // pig: the uniform chars\teamlard.mtd (table 0x4D51F0), the hat pur_hat
  // (army/skins.md § 1, § 6), and the relaxed eyes angry (0x441284).
  expect(ours.pigNations).toEqual([LARD, LARD, LARD])
  expect(SKIN_ARCHIVES[skinOf(LARD)]).toBe('Chars/TEAMLARD.MTD')
  expect(SKIN_HATS[skinOf(LARD)]).toBe('pur_hat')
  expect(wearerOf(GRUNT, skinOf(ours.pigNations[0])).lard).toBe(true)
  // exe: the voice is the slot's identity + 1, the tongue its row's nation
  // (speech/pigs.md; `[slot+2]`, `[slot+3]` written at 0x48263F, 0x48264C).
  expect(ours.pigVoices).toEqual(lard.squad.slice(0, 3).map((pig) => pig.identity + 1))
  expect(ours.pigOrigins).toEqual(lard.squad.slice(0, 3).map((pig) => pig.origin))
})

test('R5: a team already Lard is not made again', { tag: '@nodata' }, () => {
  const lard = { ...mardyCampaign(campaignAs('MARDY PIGS'), WORDS, seeded(1), NOW), name: 'MARDY PIGS' }
  // exe: `cmp byte [team+0x28E], 6; je` skips the remake (0x42B2AF).
  expect(mardyCampaign(lard, WORDS, seeded(2), NOW)).toBe(lard)
})

test('UNCHANGED: any other name, the letters exact', { tag: '@nodata' }, () => {
  // exe: a plain strcmp against fetext 749 (0x42B273..0x42B2A7).
  for (const name of ['MARDY PIG', 'MARDYPIGS', 'mardy pigs', 'NAUGHTY PIGS', 'PRYING PIGS', 'TEAM LARD']) {
    const save = campaignAs(name)
    expect(mardyCampaign(save, WORDS, seeded(1), NOW)).toBe(save)
  }
  // Words not yet read match nothing.
  const save = campaignAs('')
  expect(mardyCampaign(save, { ...WORDS, mardy: '' }, seeded(1), NOW)).toBe(save)
})

// ——— the multi-player PLAYER screen ———

const { Player } = SlotState

/** A roll that answers `rand() % n` with each of `values` in turn, then a
 * seeded stream. */
const rolls = (n: number, values: number[]): Random => {
  const rest = seeded(7)
  return () => {
    const next = values.shift()
    return next === undefined ? rest() : (next + 0.5) / n
  }
}

/** Two sides opened: side 0 American (2), side 1 Russian (3), side 0's slot 1
 * typed by hand. */
const twoSides = (): SetUpSide[] => {
  let sides = newSides([Player, Player], TEAMS, seeded(1))
  sides = openSide(sides, 0, TEAMS, rolls(6, [2]))
  sides = openSide(sides, 1, TEAMS, rolls(6, [3]))
  return renameSetUpPig(sides, 0, 1, 'MINE', sides.length)
}

test('R4: a side renamed MARDY PIGS becomes TEAM LARD on the spot, its eight Lard Grunts', { tag: '@nodata' }, () => {
  const before = twoSides()
  const sides = mardySide(renameSide(before, 0, 'MARDY PIGS'), 0, WORDS, seeded(4))
  const side = sides[0]
  // exe: the accept over record 34 runs the compare on the side on screen
  // (0x42B185..0x42B190), and `Team::Create(6)` remakes it (0x42B2C4).
  expect(side.name).toBe('TEAM LARD')
  expect(side.nation).toBe(LARD)
  // exe: every pig, the hand-typed one too, gets a Lard row (the keep flags
  // `0x51A878 + 5t + slot` are read only by 0x42A080), and all are Grunts
  // (0x4826C2 over the classes 0x450B20 gave).
  expect(side.pigs.map((pig) => pig.rank)).toEqual(Array.from({ length: 8 }, () => GRUNT))
  for (const pig of side.pigs) {
    const row = LARD_ROWS[LARD_NAMES.indexOf(pig.name)]
    expect(row).toBeDefined()
    expect([pig.face, pig.identity, pig.origin]).toEqual([row.face, row.identity, row.nation])
  }
  expect(side.renamed).toEqual(before[0].renamed)
  // exe: the nation the screen keeps for the side is not written
  // (`[0x4C1F58 + 4t]`, frontend/mardy-pigs.md § The multi-player PLAYER screen).
  expect(side.picked).toBe(2)
  // The other side is untouched.
  expect(sides[1]).toEqual(before[1])
})

test('R4: CHANGE TEAM gives a Lard side the next nation after its old one, and keeps the Grunts', { tag: '@nodata' }, () => {
  const lard = mardySide(renameSide(twoSides(), 0, 'MARDY PIGS'), 0, WORDS, seeded(4))
  const changed = changeTeam(lard, 0, TEAMS, seeded(5))[0]
  // exe: CHANGE TEAM steps `[0x4C1F58 + 4t]`, still 2, past every side's kept
  // nation, 3 the other side's: 4, the Japanese (0x42B935..0x42B94D).
  expect(changed.nation).toBe(4)
  expect(changed.picked).toBe(4)
  expect(changed.name).toBe('TEAM 4')
  // exe: 0x42A080 names pigs 0..4 anew from the nation's rows but a slot typed
  // by hand (0x42A0A9..0x42A0C2) and writes no class: the Grunts stay.
  expect(changed.pigs.slice(0, 5).map((pig) => pig.rank)).toEqual([GRUNT, GRUNT, GRUNT, GRUNT, GRUNT])
  expect(changed.pigs[1].name).toBe(lard[0].pigs[1].name)
  for (const slot of [0, 2, 3, 4]) {
    const pig = changed.pigs[slot]
    expect(pig.name).toBe(`N4P${pig.identity}`)
    // exe: an ordinary nation's row is `{k, k, k, nation}` (0x4D3040).
    expect([pig.face, pig.origin]).toEqual([pig.identity, 4])
  }
})

test('R4: back from a skirmish a Lard side keeps 6 as its nation', { tag: '@nodata' }, () => {
  const lard = mardySide(renameSide(twoSides(), 0, 'MARDY PIGS'), 0, WORDS, seeded(4))
  // exe: the frontend's mode 2 writes each team's `+0x28E` into
  // `[0x4C1F58 + 4i]` (0x427116..0x42714D).
  const back = afterSkirmish(lard)
  expect(back.map((side) => side.picked)).toEqual([LARD, 3])
  // …so CHANGE TEAM then steps from 6: (6 + 1) % 6 = 1, the French.
  expect(changeTeam(back, 0, TEAMS, seeded(5))[0].nation).toBe(1)
})

test('R4: a Lard side fields its pigs under skin 6 with their rows\' voices', { tag: '@nodata' }, () => {
  const sides = mardySide(renameSide(twoSides(), 0, 'MARDY PIGS'), 0, WORDS, seeded(4))
  // Two sides field four pigs each, row 1 − 2 + 5 (0x4A6328), and an odd slot
  // draws from side + 2's markers (0x4A6395..0x4A63A9): two markers on each of
  // sides 0..3 are enough.
  const markers = [0, 0, 1, 1, 2, 2, 3, 3].map((side, at) => marker(side, true, at + 1))
  const [ours] = mapSquads(markers, TEAMS, [], undefined, 2, seeded(1), null, { sides, pigs: FIRST_FIELD_STATES[FieldRow.Pigs] })
  // exe: a side fields its first slots under its own nation (0x4A6390..0x4A64C3),
  // the voice `[slot+2]` + 1 and the tongue `[slot+3]` (speech/pigs.md).
  expect(ours.nation).toBe(LARD)
  expect(ours.pigVoices).toEqual(sides[0].pigs.slice(0, 4).map((pig) => pig.identity + 1))
  expect(ours.pigOrigins).toEqual(sides[0].pigs.slice(0, 4).map((pig) => pig.origin))
})

test('R5: a side already Lard typed MARDY PIGS again stays as it is', { tag: '@nodata' }, () => {
  const lard = mardySide(renameSide(twoSides(), 0, 'MARDY PIGS'), 0, WORDS, seeded(4))
  const again = renameSide(lard, 0, 'MARDY PIGS')
  // exe: 0x42B2AF skips a nation-6 team; the typed name stands.
  const after = mardySide(again, 0, WORDS, seeded(9))
  expect(after).toEqual(again)
  expect(after[0].name).toBe('MARDY PIGS')
})

test('UNCHANGED: a side renamed anything else', { tag: '@nodata' }, () => {
  const named = renameSide(twoSides(), 0, 'MARDY')
  expect(mardySide(named, 0, WORDS, seeded(9))).toEqual(named)
})
