// THE PAUSE: whether the battle is the view and running, the menu opened and
// shut, and one key press against it (lib/game/pauseMenu.ts).

import { PAUSE_PITCH, pauseStopsBattle } from '../../../../lib/game/pauseMenu'
import type { PauseVerb } from '../../../../lib/game/pauseMenu'
import { playMenuClick } from '../../audio/menuClick'
import { pauseOnEngine, pressOnEngine } from '../../audio/pauseLevels'
import { KEPT_ACROSS_PAUSE } from '../../input/actions'
import { controller } from '../../input/controller'
import type { UiCore } from './core'
import { leave } from './open'

export const isBattleUp = ({ battleEl }: UiCore): boolean => !battleEl.classList.contains('hidden')

export const isRunning = (core: UiCore): boolean => {
  const { state } = core
  return isBattleUp(core) && !state.paused
}

export const setPaused = (core: UiCore, wanted: boolean): void => {
  const { speech, state } = core
  if (state.paused === wanted || !isBattleUp(core)) return
  // A NETWORK battle's pause button stops nothing (lib/game/pauseMenu.ts).
  // What it does open there, the panel over the running battle, is not built
  // (docs/facts/network-battle.md § Not built yet).
  if (wanted && !pauseStopsBattle(state.link !== null)) return
  // The menu names its abort row by the battle's player count
  // (lib/game/pauseMenu.ts, `rowLabel`): no game, no menu to name.
  const { game } = state
  if (wanted && game === null) {
    console.warn('a pause asked for with the battle shown and no game in it')
    return
  }
  state.paused = wanted
  if (state.paused && game !== null) {
    state.pause = pauseOnEngine(game.playerCount)
    // Everything goes quiet first: the 2D effects cut for good, the world's
    // muted and playing on, the line and the music held (0x43A5F0 at
    // 0x491FB0; audio/battleSound.ts). In a player's own turn the turn
    // clock's tick stops too, and play starts it over (audio/clockTick.ts).
    if (state.sound !== null) state.sound.pauseOpened()
    speech.hold()
    // …and the battle hears of it: the barrel the barrel cam hid is drawn
    // under the pause (lib/game/hiddenBarrel.ts).
    if (state.scene !== null) state.scene.battle.pauseOpened()
    // AIM // LOOK stays held across a pause: the exe reads the key afresh on
    // every pass, so one still down when the pause closes takes the view back
    // (0x4928DC, `objects/barrel-hidden.md` § What the player sees). Let go
    // under the pause, it is up here too. PAUSE's own key stays as well
    // (input/actions.ts, `KEPT_ACROSS_PAUSE`). Every other key is let go, which is
    // ours: the exe reads the walk's the same way (0x492BB2), and a pig held to
    // its walk goes on walking there (senyaak/pigs-of-worldwar#1548).
    controller.releaseAllBut(KEPT_ACROSS_PAUSE)
  } else {
    state.pause = null
    // CONTINUE and the pause button give back what the opening held
    // (0x43A6D0 at 0x491F0F, 0x492166).
    if (state.sound !== null) state.sound.pauseClosed()
    speech.resume()
    // …and the battle takes the camera back from MAP VIEW
    // (lib/game/battle/cameraBack.ts).
    if (state.scene !== null) state.scene.battle.pauseClosed()
  }
  // …and then the noise the cursor makes, heard alone on opening: the exe
  // plays its one sample at 0x64 after the mute and after the unmute
  // (0x491FC7, 0x491F84, 0x4921B5; audio/menuClick.ts).
  playMenuClick(PAUSE_PITCH.plain)
}

/**
 * ABORT's YES: the pause goes without the unmute, so nothing it stopped is
 * given back (0x492289..0x4922DE; `anim/pause-sound.md` § Left by ABORT). The
 * instructor's line goes with the battle (./open.ts, `leave`).
 */
const abandonPause = (core: UiCore): void => {
  const { state } = core
  state.paused = false
  state.pause = null
  if (state.sound !== null) state.sound.pauseAborted()
  playMenuClick(PAUSE_PITCH.plain)
}

/**
 * One key press against the pause menu: the rules say what it means and
 * what noise it makes (lib/game/pauseMenu.ts), and this is where the four
 * things it can ask for actually happen.
 */
export const pauseVerb = (core: UiCore, verb: PauseVerb): void => {
  const { speech, state } = core
  if (!state.pause) return
  // The engine has the settings BEFORE the click, so a volume step's noise
  // previews the NEW level, which is the whole point of the exe's volume-step
  // pitch (audio/menuClick.ts).
  const outcome = pressOnEngine(state.pause, verb)
  // CONTINUE and ABORT click once, as the pause goes: after the unmute
  // (0x4921B5) and in the abort's own arm (0x4922A7).
  if (outcome.sound && !outcome.resume && !outcome.abort) playMenuClick(PAUSE_PITCH[outcome.sound])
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
    abandonPause(core)
    leave(core)
  }
}
