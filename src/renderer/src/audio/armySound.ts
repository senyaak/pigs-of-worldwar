// THE ARMY'S SOUND: the team's four bytes, MODE, MASTER, SFX and VOICES
// (`army/header-fields.md`), one live copy for the app. VOLUME CONTROL works
// it, SAVE ARMY writes it and LOAD GAME puts a saved one here. The engine
// (./mixer.ts) holds levels of its own, and the two meet at four moments: a
// step of VOLUME CONTROL, a new team, a battle's start and a battle's end. A
// NETWORK game (`[0x51ABC8]`) starts and ends a battle its own way.

import type { Position } from '../../../lib/game/network/startWait'
import { VolumeRow, engineLevels, settingsOf } from '../../../lib/game/volumeControl'
import type { EngineLevels, VolumeSettings } from '../../../lib/game/volumeControl'
import { engineMix, setMasterVolume, setSfxVolume, setSoundMode, setSpeechOn } from './mixer'

export const armySound: VolumeSettings = settingsOf(engineMix())

function setEngine(levels: EngineLevels): void {
  setMasterVolume(levels.master)
  setSfxVolume(levels.sfx)
  setSpeechOn(levels.speech)
  setSoundMode(levels.mode)
}

/** A step of VOLUME CONTROL: the engine takes the army's setting for `rows`
 * and keeps its own for the others (MODE 0x42B3C6, MASTER 0x42B444, SFX
 * 0x42B4E0, VOICES 0x42B5B0). So voices a network battle left off come back
 * by a step of the VOICES row alone. */
export function applyArmySound(rows: readonly VolumeRow[]): void {
  const levels = engineLevels(armySound)
  for (const row of rows) {
    switch (row) {
      case VolumeRow.Mode:
        setSoundMode(levels.mode)
        break
      case VolumeRow.Master:
        setMasterVolume(levels.master)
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

/** A battle starts (0x4307B0 at 0x47E2B2): the engine takes the army's sound,
 * but for VOICES in a network game, which is off whatever the army holds
 * (0x430802..0x430810). The army's own byte is not written. */
export function startBattleSound(networkGame: boolean): void {
  const levels = engineLevels(armySound)
  setEngine(networkGame ? { ...levels, speech: false } : levels)
}

/** The army takes the engine's sound, in whole steps of ten: a new team
 * (0x4822C6..0x48231B), and a battle's end (`endBattleSound`). */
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
  if (networkSlot === null || networkSlot === 0) takeEngineSound()
}

/** A saved army is loaded: its sound shows on VOLUME CONTROL, and the engine
 * plays on as it was until the next battle starts (0x42C425 writes the team's
 * record and nothing of the engine). */
export function loadArmySound(saved: VolumeSettings): void {
  Object.assign(armySound, saved)
}
