// THE PAUSE: whether the battle is the view and running, the menu opened and
// shut, and one key press against it (lib/game/pauseMenu.ts).

import { PAUSE_PITCH, clickLevel, newPause, pausePress } from '../../../../lib/game/pauseMenu'
import type { PauseVerb } from '../../../../lib/game/pauseMenu'
import {
  engineMix,
  resumeAudio,
  setMasterVolume,
  setSfxVolume,
  setSpeechOn,
  suspendAudio
} from '../../audio/bank'
import { playMenuClick } from '../../audio/menuClick'
import { controller } from '../../input/controller'
import type { UiCore } from './core'
import { leave } from './open'

export const isBattleUp = ({ battleEl }: UiCore): boolean => !battleEl.classList.contains('hidden')

export const isRunning = (core: UiCore): boolean => {
  const { state } = core
  return isBattleUp(core) && !state.paused
}

export const setPaused = (core: UiCore, wanted: boolean): void => {
  const { state } = core
  if (state.paused === wanted || !isBattleUp(core)) return
  // The menu names its abort row by the battle's player count
  // (lib/game/pauseMenu.ts, `rowLabel`): no game, no menu to name.
  const { game } = state
  if (wanted && game === null) {
    console.warn('a pause asked for with the battle shown and no game in it')
    return
  }
  state.paused = wanted
  // Opening and closing make the same noise the cursor does — the exe plays
  // its one sample at 0x64 on both (0x491F84, 0x491FC7) — at the mix's own
  // level, because the click's player sits outside the suspended mixer
  // (audio/menuClick.ts).
  const mix = engineMix()
  playMenuClick(PAUSE_PITCH.plain, clickLevel(mix.master, mix.sfx))
  if (state.paused && game !== null) {
    // The menu opens on the engine's own levels, which VOLUME CONTROL on the
    // frontend writes too (audio/bank.ts, `engineMix`).
    state.pause = newPause(game.playerCount, mix)
    // The ambience playing is cut for good: the pause releases the 2D
    // channels it plays on and gives back only the others (0x43A5F0 at
    // 0x491FB0, audio/ambience.ts). In a player's own turn the turn clock's
    // tick stops too, and play starts it over (audio/clockTick.ts).
    if (state.sound !== null) state.sound.pauseOpened()
    suspendAudio()
    // Nothing stays HELD across a pause. The controller does the same on
    // blur, and for the same reason: a key that went down before the freeze
    // would drive the pig the moment it lifts.
    controller.releaseAll()
  } else {
    state.pause = null
    resumeAudio()
  }
}

/**
 * One key press against the pause menu: the rules say what it means and
 * what noise it makes (lib/game/pauseMenu.ts), and this is where the four
 * things it can ask for actually happen.
 */
export const pauseVerb = (core: UiCore, verb: PauseVerb): void => {
  const { speech, state } = core
  if (!state.pause) return
  const outcome = pausePress(state.pause, verb)
  // The settings live past the menu, on the engine, so they are handed back
  // to it — BEFORE the click, so a volume step's noise previews the NEW
  // level, which is the whole point of the exe's volume-step pitch
  // (lib/game/pauseMenu.ts, `clickLevel`).
  setMasterVolume(state.pause.master)
  setSfxVolume(state.pause.sfx)
  setSpeechOn(state.pause.speech)
  if (outcome.sound) playMenuClick(PAUSE_PITCH[outcome.sound], clickLevel(state.pause.master, state.pause.sfx))
  // Turning SPEECH off cuts the line in the air, rather than waiting for it
  // to finish quietly (0x4923EB): the instructor's, and a pig's
  // (0x43C270([mgr+0x148]) at 0x492406, audio/pigLines.ts).
  if (outcome.cutSpeech) {
    speech.stop()
    if (state.sound !== null) state.sound.speechOff()
  }
  if (outcome.resume) setPaused(core, false)
  if (outcome.abort) {
    // **AN ABORT IS A LOSS**, and that is not an interpretation: the exe
    // writes −2 into the outcome word and falls straight through into the
    // same debrief call the ordinary end takes (0x47E643 into 0x47E652),
    // and the page asks only `outcome == 0` (0x482B5E) — so −2 and the
    // ordinary −1 are one page with one pair of keys. There is no MISSION
    // ABORTED screen; gtext 189 carries those words and has no reader
    // anywhere in the executable.
    //
    // So it leaves with a VERDICT rather than as `aborted`, which stays
    // what it always meant here: the toolbar's walk-out, a remake
    // convenience the original has no button for.
    state.verdict = 'lost'
    setPaused(core, false)
    leave(core)
  }
}
