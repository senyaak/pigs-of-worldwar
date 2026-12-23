// THE ARMY'S SOUND: the team's four bytes, MODE, MASTER, SFX and VOICES
// (`army/header-fields.md`), one live copy for the app. VOLUME CONTROL works
// it, SAVE ARMY writes it and LOAD GAME puts a saved one here. The engine
// (./mixer.ts) holds levels of its own, and the two meet at five moments: the
// menus' opening, a step of VOLUME CONTROL, a new team, a battle's start and a
// battle's end. A NETWORK game (`[0x51ABC8]`) starts and ends a battle its own
// way.

import type { Position } from '../../../lib/game/network/startWait'
import {
  COLD_LEVELS,
  MASTER_STEP_MUSIC,
  VolumeRow,
  engineLevels,
  menuLevels,
  settingsOf
} from '../../../lib/game/volumeControl'
import type { EngineLevels, VolumeSettings } from '../../../lib/game/volumeControl'
import { engineMix, setMasterVolume, setMusicVolume, setSfxVolume, setSoundMode, setSpeechOn } from './mixer'

export const armySound: VolumeSettings = settingsOf(engineMix())

/** What the first team's record holds while the menus are away, for their
 * return to hand the engine; null while they are open. */
let onReturn: VolumeSettings | null = null

function setEngine(levels: EngineLevels): void {
  setMasterVolume(levels.master)
  setSfxVolume(levels.sfx)
  setSpeechOn(levels.speech)
  setSoundMode(levels.mode)
}

/** The menus open for the first time since the program's start: the engine is
 * handed constants (0x426E09..0x426E39), and the army is filled from the
 * engine after it (0x426F02), so it starts at 8 and 8 and not at 10. */
export function openMenusSound(): void {
  setEngine(COLD_LEVELS)
  takeEngineSound()
}

/**
 * The menus are open again (every entry but the first, 0x426E43..0x426EA3):
 * the engine takes MASTER and SFX at EIGHT times the first team's bytes, where
 * a battle and VOLUME CONTROL give it ten, and VOICES and MODE as they are. A
 * defect of the exe, built as it is (docs/facts/exe-fixes.md).
 *
 * The record is what the battle's end left there: in a network game the
 * battle's own sound on every machine, VOICES off, the machine's own army
 * coming back only after this (0x4271D6..0x427203).
 *
 * Nothing while the menus have not been away for a battle or the film show.
 */
export function reopenMenusSound(): void {
  if (onReturn === null) return
  setEngine(menuLevels(onReturn))
  onReturn = null
}

/** The film show played in place of a mission (0x47E894..0x47E89B): the menus
 * open again with no battle's end between, on the army as it stood. */
export function endShowSound(): void {
  onReturn = { ...armySound }
}

/** A step of VOLUME CONTROL: the engine takes the army's setting for `rows`
 * and keeps its own for the others (MODE 0x42B3C6, MASTER 0x42B444, SFX
 * 0x42B4E0, VOICES 0x42B5B0). So voices a network battle left off come back
 * by a step of the VOICES row alone. MASTER's puts the playing piece at full
 * times the new MASTER besides, not at its cue's level, until the next play
 * (0x42B44F..0x42B451): a defect of the exe, built as it is
 * (docs/facts/exe-fixes.md). */
export function applyArmySound(rows: readonly VolumeRow[]): void {
  const levels = engineLevels(armySound)
  for (const row of rows) {
    switch (row) {
      case VolumeRow.Mode:
        setSoundMode(levels.mode)
        break
      case VolumeRow.Master:
        setMasterVolume(levels.master)
        setMusicVolume(MASTER_STEP_MUSIC)
        break
      case VolumeRow.Sfx:
        setSfxVolume(levels.sfx)
        break
      case VolumeRow.Voices:
        setSpeechOn(levels.speech)
        break
    }
  }
}

/**
 * A battle starts (0x4307B0 at 0x47E2B2): the engine takes the army's sound.
 *
 * In a NETWORK game it is `firstSound`, the first player's, on every machine:
 * each reads the first team's record, and the players' records were copied in
 * by their places (0x42ECA6..0x42ECB4). VOICES are off there whatever that
 * army holds (0x430802..0x430810). Null in every other game. This machine's
 * own army is not written.
 */
export function startBattleSound(firstSound: VolumeSettings | null): void {
  setEngine(firstSound === null ? engineLevels(armySound) : { ...engineLevels(firstSound), speech: false })
}

/** The army takes the engine's sound, in whole steps of ten: the program's
 * start (`openMenusSound`), a new team (0x4822C6..0x48231B), and a battle's
 * end (`endBattleSound`). A new team made in menus open again after a battle
 * takes their lowered levels, 10 become 8 and 8 become 6: a defect of the exe,
 * built as it is (docs/facts/exe-fixes.md). */
export function takeEngineSound(): void {
  Object.assign(armySound, settingsOf(engineMix()))
}

/**
 * A battle ends: the army keeps the sound it ends on, the pause menu's changes
 * with it (0x430A40 at 0x47E5A3). `networkSlot` is this machine's place among
 * a network game's players, null in every other game.
 *
 * In a network game that write lands on the FIRST player's record and its
 * snapshot, and each machine then takes its own army back from the snapshots
 * of the launch (0x4271D6..0x427203). So the first player's army comes home
 * with VOICES off and every other one as it went in: a defect of the exe,
 * built as it is (docs/facts/exe-fixes.md).
 */
export function endBattleSound(networkSlot: Position | null): void {
  onReturn = settingsOf(engineMix())
  if (networkSlot === null || networkSlot === 0) takeEngineSound()
}

/** A saved army is loaded: its sound shows on VOLUME CONTROL, and the engine
 * plays on as it was until the next battle starts (0x42C425 writes the team's
 * record and nothing of the engine). */
export function loadArmySound(saved: VolumeSettings): void {
  Object.assign(armySound, saved)
}
