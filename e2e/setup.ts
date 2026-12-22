// BEFORE A RUN: clear what the last one left, and say where the game is.
//
// A launched app reads the game's folder from its `.env` (`src/main/gameDir.ts`)
// and stops on the welcome screen without one. Every spec that is not about
// that screen starts located, so the file is written here for any run, whatever
// specs were asked for. Typing the path in is `e2e/000/foundation.spec.ts`'s
// subject, in a file of its own.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, PHASE_ENV } from './launch'
import clearScratch from './scratch'

export default function setup(): void {
  clearScratch()
  // The unit suite runs through here too, on machines with no game. A file left
  // from a game that has moved goes, so the shared app says what is missing.
  if (!existsSync(path.join(GAME_DIR, 'warhogs_.exe'))) {
    rmSync(PHASE_ENV, { force: true })
    return
  }
  mkdirSync(path.dirname(PHASE_ENV), { recursive: true })
  writeFileSync(PHASE_ENV, `GAME_DIR=${GAME_DIR}\n`, 'utf8')
}
