// THE CAMPAIGN'S FILE IS WRITTEN BY SAVE ARMY ALONE (#696): the renderer's
// live campaign (renderer/src/campaign.ts) over a stand-in bridge that keeps
// what it is asked to write. No window, no installation.
//
// `[exe]`, the disasm repo's `frontend/load-save.md`: the one writer of a
// team's file is record 21's action 25 (0x42C399).

import { test, expect } from '@playwright/test'

import './standInAudio'
import * as campaign from '../src/renderer/src/campaign'
import { armySound, startBattleSound } from '../src/renderer/src/audio/armySound'
import { engineMix, setMasterVolume, setSfxVolume, setSoundMode, setSpeechOn } from '../src/renderer/src/audio/mixer'
import { bindings } from '../src/renderer/src/input/bindings'
import { defaultBindings, storeKey } from '../src/lib/game/controlBindings'
import { BLANK_RECORD, rollTeam } from '../src/lib/game/nameRoll'
import { promote } from '../src/lib/game/promotion'
import { seeded } from '../src/lib/game/random'
import { SQUAD_SIZE, newSquad } from '../src/lib/game/roster'
import { TrainingAnswer, parse, serialise } from '../src/lib/game/save'
import type { SavedArmy } from '../src/lib/game/save'
import { SLOTS } from '../src/lib/game/saveSlots'

/** The saves folder, as the bridge to the main process would keep it. */
const files = new Map<string, string>()

/** The bridge's two save calls, and nothing else: any other is a failure. */
const api = {
  listSaves: () => Promise.resolve({ ok: true, saves: [...files].map(([name, text]) => ({ name, text })) }),
  writeSave: (name: string, text: string) => {
    files.set(name, text)
    return Promise.resolve({ ok: true })
  }
}

const pigs = Array.from({ length: SQUAD_SIZE }, (_, i) => `PIG ${i + 1}`)
const raise = (name: string): void => void campaign.begin(name, 0, newSquad(pigs, [], 0))

/** The army in a slot's file. */
function armyIn(slot: string): SavedArmy {
  const army = parse(files.get(slot) ?? '')
  if (!army) throw new Error(`${slot} holds no army`)
  return army
}

test.beforeEach(() => {
  ;(globalThis as unknown as { window: { api: typeof api } }).window = { api }
  files.clear()
  Object.assign(bindings, defaultBindings())
  setMasterVolume(100)
  setSfxVolume(100)
  setSpeechOn(true)
  setSoundMode(1)
})

test('a campaign begun, edited and won writes no file', { tag: '@nodata' }, () => {
  // exe: no autosave: nothing between a new team and SAVE ARMY writes
  // `savearmyN` (`frontend/load-save.md`, the one call 0x42C41B).
  raise('FORGETFUL')
  campaign.answerTraining(TrainingAnswer.No)
  expect(campaign.current()!.position).toBe(1)
  expect(campaign.missionWonResult()).not.toBeNull()
  campaign.acceptMission()
  expect(campaign.current()!.position).toBe(2)
  // The win's tokens buy a promotion: rank 1 is a GRUNT's first way up.
  campaign.amend((save) => promote(save, 0, 1))
  expect(campaign.current()!.squad[0].rank).toBe(1)
  // …and a mission lost, whose result is thrown away.
  campaign.discardMission()
  expect([...files.keys()]).toEqual([])
})

test('#703 R3: a won mission stands once CONTINUE takes it, paid its own award and nothing banked', { tag: '@nodata' }, () => {
  // exe: debrief/close-keys.md — SPACE on the win's page runs the award and
  // the step (0x484EC5..0x484F3D), ESC is RETRY and rolls back to START
  // MISSION's backup (0x484F5A..0x484F63, 0x450950); there is no replay and no
  // per-mission record to bank against (army/notes.md § Header).
  raise('WINNERS')
  campaign.answerTraining(TrainingAnswer.No)
  campaign.amend((save) => ({ ...save, position: 3, tokens: 4 }))
  campaign.missionWonResult([], 1)
  const won = campaign.acceptMission()!
  // exe: 0x484EFF — 1 for the level, 1 for all five through, 1 a PROPOINT.
  expect(won.position).toBe(4)
  expect(won.tokens).toBe(4 + 3)
  expect(Object.keys(won)).not.toContain('medals')
  expect(Object.keys(won)).not.toContain('fought')
  // RETRY on the next win throws that result away: the save is the one
  // CONTINUE left.
  campaign.missionWonResult()
  campaign.discardMission()
  expect(campaign.current()!.position).toBe(4)
  expect(campaign.current()!.tokens).toBe(7)
})

test('#1365 R4: a launch rolls the enemy over the one before, and RETRY keeps it', { tag: '@nodata' }, () => {
  raise('LAUNCHED')
  campaign.launchEnemy(3, seeded(7))
  const first = campaign.enemySquad()!
  // exe: army/final-army.md § RETRY: the launch 0x41A320 is not run again.
  campaign.missionLostResult()
  campaign.discardMission()
  expect(campaign.enemySquad()).toBe(first)
  // exe: 0x482557..0x482579: the record's slots still hold the last enemy's
  // identities, a new campaign's too (the record is the process's, 0x51F3D0).
  raise('NEXT')
  campaign.launchEnemy(5, seeded(8))
  expect(campaign.enemySquad()).toEqual(rollTeam(5, first.map((row) => row.identity), seeded(8)))
  expect(campaign.enemySquad()).not.toEqual(rollTeam(5, BLANK_RECORD, seeded(8)))
})

test('#1365 R1: a new squad is rolled over the identities the last campaign left', { tag: '@nodata' }, () => {
  raise('BEFORE')
  campaign.amend((save) => ({ ...save, squad: [...save.squad].reverse() }))
  // exe: 0x42BC26, 0x42BC42: the new team takes the same record, whose slots
  // nothing cleared (0x482260 does not write them).
  expect(campaign.heldIdentities()).toEqual([7, 6, 5, 4, 3, 2, 1, 0])
})

test('SAVE ARMY writes the campaign into the slot chosen, over what was there', { tag: '@nodata' }, async () => {
  // exe: 0x42C399..0x42C41B: the team as it stands into `savearmyN`, N the lit
  // row, with nothing asked and nothing else written.
  raise('FIRST')
  await campaign.saveTo(SLOTS[3])
  raise('SECOND')
  campaign.answerTraining(TrainingAnswer.No)
  await campaign.saveTo(SLOTS[3])
  expect([...files.keys()]).toEqual(['savearmy3'])
  expect(armyIn('savearmy3').name).toBe('SECOND')
  expect(armyIn('savearmy3').position).toBe(1)
  // A slot whose file cannot be read is written over the same way.
  files.set('savearmy5', 'not an army')
  await campaign.saveTo(SLOTS[5])
  expect(armyIn('savearmy5').name).toBe('SECOND')
})

test('what changes after a save is not in the file until it is saved again', { tag: '@nodata' }, async () => {
  // exe: the campaign belongs to no slot: LOAD GAME reads a file once
  // (0x42C48D) and only another SAVE ARMY writes one.
  raise('HALFWAY')
  await campaign.saveTo(SLOTS[0])
  campaign.adopt(armyIn('savearmy0'))
  campaign.answerTraining(TrainingAnswer.No)
  expect(campaign.current()!.position).toBe(1)
  expect(armyIn('savearmy0').position).toBe(0)
})

test('a career once chosen goes with the army, and one never chosen does too', { tag: '@nodata' }, async () => {
  // exe: `[team+4]` bit 0 is in the record SAVE ARMY writes whole (0x42C414)
  // and LOAD GAME reads whole (0x42C48D); the choice sets it
  // (0x42C63F..0x42C644, `frontend/help-box.md` § The hint).
  raise('CHOOSY')
  campaign.answerTraining(TrainingAnswer.No)
  campaign.missionWonResult()
  campaign.acceptMission()
  await campaign.saveTo(SLOTS[0])
  campaign.amend((save) => promote(save, 0, 1))
  await campaign.saveTo(SLOTS[1])
  expect(campaign.adopt(armyIn('savearmy0')).careerChosen).toBe(false)
  expect(campaign.adopt(armyIn('savearmy1')).careerChosen).toBe(true)
  // …and from a loaded army into the next file.
  await campaign.saveTo(SLOTS[2])
  expect(armyIn('savearmy2').careerChosen).toBe(true)
})

test('the eight slots show what can be read and nothing else', { tag: '@nodata' }, async () => {
  // exe: 0x42D36A and 0x42D3E3: a file that is not there and one whose nation
  // is past the last are the same empty slot.
  raise('REAL')
  const army = JSON.parse(serialise(campaign.current()!, armyInForce())) as object
  files.set('savearmy1', JSON.stringify(army))
  files.set('savearmy2', JSON.stringify({ ...army, nation: 9 }))
  files.set('savearmy3', 'half a fi')
  files.set('stray', JSON.stringify(army))
  expect((await campaign.listCampaigns()).map((one) => one.slot)).toEqual(['savearmy1'])
})

const armyInForce = (): SavedArmy['settings'] => ({
  sound: { ...armySound },
  keys: [...bindings.keys],
  pad: [...bindings.pad]
})

test('the sound goes with the army, and a loaded one is heard from the next battle', { tag: '@nodata' }, async () => {
  raise('QUIET')
  // As VOLUME CONTROL leaves them (ui/volumeControl.ts).
  Object.assign(armySound, { mode: 2, master: 4, sfx: 6, voices: 0 })
  await campaign.saveTo(SLOTS[0])
  expect(armyIn('savearmy0').settings.sound).toEqual({ mode: 2, master: 4, sfx: 6, voices: 0 })

  // exe: 0x4822C6..0x48231B: a new team takes the engine's levels, not the
  // last team's.
  raise('LOUD')
  expect(armySound).toEqual({ mode: 1, master: 10, sfx: 10, voices: 1 })

  // exe: LOAD GAME writes the team's record and nothing of the engine
  // (0x42C48D, `army/header-fields.md`): the AUDIO screen has the army's, the
  // engine the old ones.
  campaign.adopt(armyIn('savearmy0'))
  expect(armySound).toEqual({ mode: 2, master: 4, sfx: 6, voices: 0 })
  expect(engineMix()).toEqual({ master: 100, sfx: 100, speech: true, mode: 1 })
  // exe: 0x4307B0 at 0x47E2B2: a battle starts at ten times the bytes.
  startBattleSound(null)
  expect(engineMix()).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })
})

test('the bindings in force go with the army, and come back unless one was rebound', { tag: '@nodata' }, async () => {
  // exe: 0x42C39F..0x42C3C8: the ones in force at the save. `Z` is 0x2C.
  raise('KEYS')
  storeKey(bindings, 0, 0x2c)
  await campaign.saveTo(SLOTS[0])
  const saved = armyIn('savearmy0').settings.keys
  expect(saved).toEqual(bindings.keys)

  // The app started again: the defaults, and nothing rebound.
  Object.assign(bindings, defaultBindings())
  campaign.adopt(armyIn('savearmy0'))
  expect(bindings.keys).toEqual(saved)

  // exe: 0x42C4E2: anything rebound since the start, and LOAD restores none.
  Object.assign(bindings, defaultBindings())
  storeKey(bindings, 1, 0x1e)
  campaign.adopt(armyIn('savearmy0'))
  expect(bindings.keys).not.toEqual(saved)
  expect(bindings.keys).toContain(0x1e)
})
