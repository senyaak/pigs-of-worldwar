// A LOST MISSION, AND THE TWO KEYS OFF ITS PAGE (#707): RETRY rolls the team
// back, EDIT SQUAD keeps what the loss page left — every pig the battle killed
// back on the roster, marked — and the next won mission's newspaper counts
// the marks as losses. Then the fill after a won mission that lost pigs for
// good. The renderer's live campaign (renderer/src/campaign.ts) over the pure
// rules (lib/game/lossMark.ts, lib/game/roster.ts); no window, no
// installation.
//
// `[exe]`, the disasm repo's `debrief/edit-squad.md` throughout.

import { test, expect } from '@playwright/test'
import { seeded } from '../src/lib/game/random'

import './standInAudio'
import * as campaign from '../src/renderer/src/campaign'
import { markFront, paperCount } from '../src/lib/game/lossMark'
import { fieldedAt } from '../src/lib/game/missions'
import { paperFor } from '../src/lib/game/newspaper'
import { SQUAD_SIZE, fall, newSquad, regroup, standing, type Pig } from '../src/lib/game/roster'
import { finishMission, newGame, nextMap, parse, serialise } from '../src/lib/game/save'
import { newArmySettings } from '../src/lib/game/armySettings'
import { Rotation, freshRotations } from '../src/lib/game/voiceRotations'
import { RowFace, debriefRows } from '../src/renderer/src/ui/debriefRows'

const NAMES = ['P0', 'P1', 'P2', 'P3', 'P4', 'R5', 'R6', 'R7']
const IDENTITIES = [8, 2, 4, 1, 3, 7, 5, 6]
const squadOf = (): Pig[] => newSquad(NAMES, IDENTITIES, 0)

/** The campaign standing at `position`, with `tokens` to spend. */
function raiseAt(position: number, tokens: number): void {
  campaign.begin('LOSERS', 0, squadOf())
  campaign.amend((save) => ({ ...save, position, tokens, squad: save.squad.map((pig, slot) => ({ ...pig, rank: slot })) }))
}

/** The live roster as the battle leaves it: `dead` down in that order —
 * main.ts stamps the battle's dead onto the save itself before the page. */
function lose(dead: number[]): void {
  const save = campaign.current()
  if (!save) throw new Error('no campaign')
  for (const slot of dead) fall(save.squad, slot)
}

/** Where a pig stands in its lines after a battle that walked it on. */
const spoken = { ...freshRotations(), [Rotation.Turn]: 1, [Rotation.Fire]: 4 }

test('R1: RETRY puts the squad, the points and the dead back as START MISSION left them', { tag: '@nodata' }, () => {
  raiseAt(2, 7)
  const before = structuredClone(campaign.current())
  lose([1, 3])
  campaign.missionLostResult(Array(fieldedAt(2)).fill(spoken))
  // exe: § RETRY, 0x482B95 → 0x450950 — SPACE returns 0 and the wrapper copies
  // the whole team back from the backup START MISSION wrote (0x450954..0x45095F):
  // roster, points `+0x50`, position `+0x53`, every pig's bytes — the loss
  // page's stamp and the battle's voice lines undone with the rest.
  campaign.discardMission()
  expect(campaign.afterMission()).toBeNull()
  expect(campaign.current()).toEqual(before)

  // An EDIT SQUAD's mark from an earlier loss is in that backup, so RETRY keeps it.
  lose([0])
  campaign.missionLostResult()
  campaign.acceptMission()
  const marked = structuredClone(campaign.current())
  expect(marked?.squad.slice(0, 5).every((pig) => pig.lossMark)).toBe(true)
  lose([2, 4])
  campaign.missionLostResult()
  campaign.discardMission()
  expect(campaign.current()).toEqual(marked)
  // That RETRY takes the field with no squad screen between is the wiring's,
  // pinned in the running app by e2e/002/final-army.spec.ts (SPACE on the
  // loss page, then the map and the briefing).
})

test('R2: EDIT SQUAD keeps all eight, the dead alive again in their own rows, no DRAFT, nothing paid', { tag: '@nodata' }, () => {
  raiseAt(2, 7)
  const before = structuredClone(campaign.current())
  if (!before) throw new Error('no campaign')
  lose([1, 3])
  campaign.missionLostResult(Array(fieldedAt(2)).fill(spoken))
  // exe: § EDIT SQUAD — ESC returns 2 on a loss (0x484F5A..0x484F63) and the
  // wrapper skips the rollback (0x482BCC); the result IS the campaign.
  const after = campaign.acceptMission()
  if (!after) throw new Error('no campaign')

  // exe: 0x4848CF..0x4848EF — the loss page writes 1 into every front slot,
  // the dead included (0x4848DB), so the fill 0x482810 finds no empty slot
  // and drafts nobody: the dead are back under their own names, identities
  // (faces) and ranks, in their own slots.
  expect(after.squad.map((pig) => pig.name)).toEqual(NAMES)
  expect(after.squad.map((pig) => pig.identity)).toEqual(IDENTITIES)
  expect(after.squad.map((pig) => pig.rank)).toEqual(before.squad.map((pig) => pig.rank))
  expect(after.squad).toHaveLength(SQUAD_SIZE)
  expect(after.squad.every(standing)).toBe(true)
  expect(after.drafts).toBe(before.drafts)
  // exe: § EDIT SQUAD — `Team::EndOfMission` 0x450970 and the award
  // 0x484EB0..0x484F38 sit past the `won` test 0x484EC7: no points (`+0x50`
  // unchanged, so the PROPOINTs picked up are never paid, 0x48488B), no
  // missions or score (0x450993, 0x45099A), no step, and START MISSION
  // offers the same mission.
  expect(after.tokens).toBe(before.tokens)
  expect(after.squad.map((pig) => [pig.missions, pig.score])).toEqual(before.squad.map((pig) => [pig.missions, pig.score]))
  expect(after.position).toBe(before.position)
  expect(nextMap(after)).toBe(nextMap(before))
  // Nothing undoes the battle: the voice lines it stepped on the roster
  // stay stepped (lib/game/voiceRotations.ts, the slot's `+0x04..+0x06`).
  expect(after.squad.slice(0, fieldedAt(2)).every((pig) => pig.rotations[Rotation.Fire] === 4)).toBe(true)
  expect(after.squad.slice(fieldedAt(2)).every((pig) => pig.rotations[Rotation.Fire] === 0)).toBe(true)
  // …and every front slot carries the page's 1, the bench its 2.
  expect(after.squad.map((pig) => pig.lossMark)).toEqual([true, true, true, true, true, false, false, false])
})

test('R2: the loss page draws the dead as R.I.P. and the living wounded', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § What it draws, 0x4848DE..0x4848EB — on a loss an
  // occupied slot is state 1 (wounded) and an emptied one 2 (`r_i_p`); past
  // the fielded count the face drops to the bare identity (0x4849C5).
  const squad = squadOf()
  fall(squad, 1)
  fall(squad, 0)
  expect(debriefRows(squad, false, fieldedAt(1)).map((row) => row.face)).toEqual([
    RowFace.Rip, RowFace.Rip, RowFace.Wounded, RowFace.Plain, RowFace.Plain
  ])
  expect(debriefRows(squad, false, 5).map((row) => row.face)).toEqual([
    RowFace.Rip, RowFace.Rip, RowFace.Wounded, RowFace.Wounded, RowFace.Wounded
  ])
})

test('R2: the page marks all five front slots, with no fielded gate', { tag: '@nodata' }, () => {
  // exe: 0x4848CF..0x4848EF walks slots 0..4 (`mov eax, 0x51F198`, five rounds
  // of +0x40) whatever the fielded count: on ESTU, which fields three, slots 3
  // and 4 are marked too, and the bench never.
  const squad = squadOf()
  fall(squad, 2)
  const marked = markFront(squad)
  expect(marked.map((pig) => pig.lossMark)).toEqual([true, true, true, true, true, false, false, false])
  expect(marked.every(standing)).toBe(true)
  // Copying: the squad handed in is not written to.
  expect(squad[2].fell).toBe(0)
  expect(squad.every((pig) => !pig.lossMark)).toBe(true)
})

test('R3: the next win\'s paper counts every front pig still carrying the mark as lost', { tag: '@nodata' }, () => {
  // The roster straight after an EDIT SQUAD: the five front slots at 1.
  const edited = markFront(squadOf())

  // exe: § Byte `+0x00` = 1 — 0x450B00 counts team 0's slots 0..4 whose byte
  // is not 2 (0x450B0A). A flawless win after an EDIT SQUAD counts all five…
  expect(paperCount(edited)).toBe(5)
  // …so its paper is `pic05` and, though BEACH (map 2) has one, no special
  // story: the special wants the count below 5 (0x45C803..0x45C808).
  expect(paperFor(paperCount(edited), 3, 3, 2)).toEqual({ photo: 5, story: 16 + (3 % 4) })

  // A marked pig that dies and gets up is given 2 by `Team::EndOfMission`
  // (0x4509F5) and no longer counts; one gone for good leaves 0 and counts.
  const won = structuredClone(edited)
  fall(won, 0)
  fall(won, 1)
  fall(won, 2)
  // Three down: slot 0, the first, is gone; 1 and 2 get up (0x4509F1).
  expect(paperCount(won)).toBe(3)

  // With no mark the count is the pigs lost for good, and nothing else.
  const plain = squadOf()
  fall(plain, 0)
  fall(plain, 1)
  fall(plain, 2)
  expect(paperCount(plain)).toBe(1)
  expect(paperCount(squadOf())).toBe(0)

  // Only slots 0..4 are counted: a marked pig moved to the bench is not, and a
  // bench pig moved to the front carries its 2 (the swap moves the whole slot).
  const swapped = [...edited]
  ;[swapped[0], swapped[5]] = [swapped[5], swapped[0]]
  expect(paperCount(swapped)).toBe(4)
})

test('R3: the mark outlives the next win for a pig that came through it alive, and goes with SAVE TEAM', { tag: '@nodata' }, () => {
  // exe: § Byte `+0x00` = 1 — nothing turns 1 back into 2 but the returning
  // test (0x4509F5), `Recruit` (0x482762) and `Team::Create` (0x4826C5); a
  // pig that came through the next won mission alive keeps its 1.
  const squad = markFront(squadOf())
  fall(squad, 0)
  fall(squad, 1)
  fall(squad, 2)
  const { squad: next } = regroup(squad, 0, 0, seeded(1))
  // Slot 0 was lost: R7 steps in with its 2; slots 1, 2 got up with a 2;
  // slots 3, 4 came through with their 1; DRAFT1 at the bottom with a 2.
  expect(next.map((pig) => [pig.name, pig.lossMark])).toEqual([
    ['R7', false], ['P1', false], ['P2', false], ['P3', true], ['P4', true],
    ['R5', false], ['R6', false], ['DRAFT1', false]
  ])
  expect(paperCount(next)).toBe(2)
  // exe: 0x4509DE..0x4509F5 — the returning test reads the kept order of death
  // alone, over all eight slots: a marked pig on the bench that fell in the
  // battle EDIT SQUAD left is given 2 by a win that empties a slot…
  const benched = squadOf().map((pig, slot) => (slot === 6 ? { ...pig, lossMark: true, deathOrder: 0 } : pig))
  // …and by no other: with all eight standing the loop does not run (0x4509C2).
  expect(regroup(benched, 0, 0, seeded(1)).squad[6].lossMark).toBe(true)
  fall(benched, 0)
  expect(regroup(benched, 0, 0, seeded(1)).squad[6].lossMark).toBe(false)
  // Three down: the test is for an order of 1 or more, and its 0 stays marked.
  fall(benched, 1)
  fall(benched, 2)
  expect(regroup(benched, 0, 0, seeded(1)).squad.find((pig) => pig.name === 'R6')?.lossMark).toBe(true)
  // A fresh team holds no mark.
  expect(squadOf().every((pig) => !pig.lossMark)).toBe(true)

  // exe: § What the save holds — SAVE TEAM writes the live record whole
  // (0x42C414..0x42C41B) and LOAD reads it back as it is (0x42C425), the 1s
  // included.
  const save = { ...newGame('MARKED', 0, markFront(squadOf()), '2026-12-20T00:00:00Z'), position: 3 }
  const loaded = parse(serialise(save, newArmySettings()))
  expect(loaded?.squad.map((pig) => pig.lossMark)).toEqual([true, true, true, true, true, false, false, false])
})

test('R3: a save from before the mark loads with every pig at 2', { tag: '@nodata' }, () => {
  const save = newGame('OLD', 0, squadOf(), '2026-12-20T00:00:00Z')
  const v5 = JSON.parse(serialise(save, newArmySettings())) as { version: number; squad: { lossMark?: boolean }[] }
  v5.version = 5
  for (const pig of v5.squad) delete pig.lossMark
  const loaded = parse(JSON.stringify(v5))
  expect(loaded?.squad.every((pig) => pig.lossMark === false)).toBe(true)
})

test('R4: a win that lost pigs for good fills the holes from the bottom of the bench, the DRAFTs at the bottom', { tag: '@nodata' }, () => {
  // exe: § Compaction, 0x482810 — k empty slots point a tail at 8 − k
  // (0x482833..0x482843); each empty slot in order takes a DRAFT (0x48284D),
  // swaps it with the tail (0x482852..0x48287C) and moves the tail on
  // (0x482879). `[measured]` army/roster-fill.py prints these three rows.
  const after = (order: number[]): string[] => {
    const squad = squadOf()
    for (const slot of order) fall(squad, slot)
    return regroup(squad, 0, 0, seeded(1)).squad.map((pig) => pig.name)
  }
  // One gone (three down, slot 1 first): slot 7 steps in.
  // roster-fill.py: P0 -- P2 P3 P4 R5 R6 R7 -> P0 R7 P2 P3 P4 R5 R6 DRAFT1
  expect(after([1, 0, 4])).toEqual(['P0', 'R7', 'P2', 'P3', 'P4', 'R5', 'R6', 'DRAFT1'])
  // Two gone (four down, slots 0 and 2 first): slots 6 and 7.
  // roster-fill.py: -- P1 -- P3 P4 R5 R6 R7 -> R6 P1 R7 P3 P4 R5 DRAFT1 DRAFT2
  expect(after([0, 2, 1, 3])).toEqual(['R6', 'P1', 'R7', 'P3', 'P4', 'R5', 'DRAFT1', 'DRAFT2'])
  // Three gone (slots 1, 2, 3 first): slots 5..7.
  // roster-fill.py: P0 -- -- -- P4 R5 R6 R7 -> P0 R5 R6 R7 P4 DRAFT1 DRAFT2 DRAFT3
  expect(after([1, 2, 3, 0, 4])).toEqual(['P0', 'R5', 'R6', 'R7', 'P4', 'DRAFT1', 'DRAFT2', 'DRAFT3'])

  // exe: § A DRAFT — class 0, a GRUNT, zero counts, `Pig::Init`'s rotations,
  // named DRAFT + the team's own counter (`team+0x28F`, 0x48276A..0x482776),
  // which runs on from the save.
  const squad = squadOf()
  for (const slot of [1, 0, 4]) fall(squad, slot)
  const won = finishMission({ ...newGame('T', 0, squadOf(), 'now'), position: 4, drafts: 6 }, squad, 0, 'now', seeded(1))
  expect(won.drafts).toBe(7)
  expect(won.squad[7]).toMatchObject({ name: 'DRAFT7', rank: 0, missions: 0, score: 0, fell: -1, lossMark: false, rotations: freshRotations() })
  expect(new Set(won.squad.map((pig) => pig.identity)).size).toBe(SQUAD_SIZE)
})

test('R5: a lost mission does not step the campaign, whichever key leaves its page', { tag: '@nodata' }, () => {
  // exe: § EDIT SQUAD — no `Team::EndOfMission`, so no step of `+0x53`; § RETRY
  // — the rollback copies the position back with the rest.
  raiseAt(6, 0)
  lose([0])
  campaign.missionLostResult()
  campaign.acceptMission()
  expect(campaign.current()?.position).toBe(6)
  lose([0, 1])
  campaign.missionLostResult()
  campaign.discardMission()
  expect(campaign.current()?.position).toBe(6)
})
