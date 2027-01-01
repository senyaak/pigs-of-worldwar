// THE BATTLE UNDER THE PREGAME CARD, the exe's mode 0 (`turns/pregame-card.md`,
// lib/game/pregameCard.ts): the world steps and the canopies come down, and
// there is no turn: its clock stands and no pig is anybody's to drive.

import { PregameItem, pregamePass } from '../pregameCard'
import type { PregameInput } from '../pregameCard'
import type { BattleCore } from './core'
import { dressBystanders, standIdle } from './dress'
import { descend } from './handover'
import { startBattle } from './opening'
import { raiseOpeningWait } from './openingWait'
import { worldBeat } from './worldBeat'

/** One frame of it; whether the card stands. */
export const pregameBeat = (core: BattleCore, delta: number): boolean => {
  if (core.state.pregame === null) return false
  if (descend(core, delta)) return true
  worldBeat(core, delta)
  const acting = core.game.currentPig
  // A generated level's pig getting up plays that out first (0x46EDA2..0x46EE04).
  if (!core.anim.animating(acting)) standIdle(core, acting)
  core.anim.overlay(acting, -1, 0)
  dressBystanders(core, acting)
  return true
}

/**
 * A pass of the players' word (0x490976..0x490B71). PLAY THIS LEVEL writes mode
 * 1 and calls `StartGame` again: the birds, bees and butterflies come
 * (0x49695C..0x496C25), and the camera goes where three/battle/openingView.ts
 * has it; a pig still on its canopy holds the start off as in any opening
 * (`openingDrop`). GENERATE ANOTHER
 * ends the battle, which whoever opened it hears.
 */
export const takePregamePass = (core: BattleCore, input: PregameInput): void => {
  const { state, emit } = core
  if (state.pregame === null) return
  const pass = pregamePass(state.pregame, input)
  state.pregame = pass.lit
  if (pass.moved) emit({ kind: 'pregameClicked' })
  if (pass.taken === null) return
  emit({ kind: 'pregameClicked' })
  if (pass.taken === PregameItem.Another) {
    emit({ kind: 'generateAnother' })
    return
  }
  state.pregame = null
  raiseOpeningWait(core)
  core.animals.start()
  emit({ kind: 'cameraReset' })
  startBattle(core)
}
