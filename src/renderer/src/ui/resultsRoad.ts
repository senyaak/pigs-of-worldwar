// WHERE BATTLE RESULTS LETS GO TO: the page's own answer (`pageExit` in
// lib/game/resultsKeys.ts) turned into the screen that comes up.
//
// - The same level again, which only a game on one machine answers.
// - Else the front end in mode 2, over the load screen. With a network game
//   still held, its host lands on MULTI-PLAYER SELECT LEVEL and a joiner on
//   its PLAYER screen, and the game goes on
//   (`frontend/network-results-esc.md` in the disasm repo,
//   0x427207..0x42721D); with none, the level select the skirmish was started
//   from.

import { PageExit } from '../../../lib/game/resultsKeys'
import type { NetSession } from './network/session'

export interface ResultsDoors {
  session: Pick<NetSession, 'held' | 'hosting' | 'afterBattle'>
  /** The same level again, from the teams as they were. */
  again(): void
  /** The load screen over `pigbkpc1`, then `open`. */
  toFrontend(open: () => void): void
  /** The level select, on one machine. */
  levelSelect(): void
  /** The level select of a network game's host. */
  hostLevelSelect(): void
  /** A joiner's PLAYER screen. */
  playerScreen(): void
}

export function leaveResults(exit: PageExit, doors: ResultsDoors): void {
  const { session } = doors
  if (exit === PageExit.Replay) {
    doors.again()
    return
  }
  if (!session.held()) {
    doors.toFrontend(doors.levelSelect)
    return
  }
  doors.toFrontend(() => {
    session.afterBattle()
    if (session.hosting()) doors.hostLevelSelect()
    else doors.playerScreen()
  })
}
