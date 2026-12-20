// What the launcher was last told, on disk and in hand. The shape is
// lib/game/launchSettings.ts; this file knows a place and some text.
//
// **The MACHINE's, not a team's.** The original keeps it in a `launch.bin` of
// its own beside the exe, apart from every save (0x4819B0, 0x481AF0), so here
// it is a file of its own in `userData`, like the remembered game folder of a
// packaged build (./gameDir.ts): one for every checkout, outside `saves/`, and
// never in the player's own installation. POW_LAUNCH_FILE moves it, so a test
// run never touches a real one.

import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { formatLaunch, parseLaunch } from '../lib/game/launchSettings'
import type { LaunchSettings } from '../lib/game/launchSettings'
import { reportFailure } from './failures'

const launchFile = (): string =>
  process.env['POW_LAUNCH_FILE'] ?? path.join(app.getPath('userData'), 'launch.bin')

/** What this run was started with. */
let current: LaunchSettings = parseLaunch(null, 1)

/** The settings this run goes by, for whatever asks after the launcher. */
export const launchSettings = (): LaunchSettings => current

/** What the launcher opens with, on a machine of this many displays. */
export function recallLaunch(adaptors: number): LaunchSettings {
  let text: string | null = null
  try {
    text = readFileSync(launchFile(), 'utf8')
  } catch (error) {
    // No file yet is a first start, and the only "no" this read may take.
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      reportFailure('reading the launch settings', error)
    }
  }
  current = parseLaunch(text, adaptors)
  return current
}

/** Start was pressed on these: this run's, and the next launcher's. */
export function rememberLaunch(settings: LaunchSettings, adaptors: number): LaunchSettings {
  const text = formatLaunch(settings)
  // Read back through the file's own rules, so what the run goes by is what
  // the next one will open with.
  current = parseLaunch(text, adaptors)
  try {
    writeFileSync(launchFile(), text, 'utf8')
  } catch (error) {
    reportFailure('remembering the launch settings', error)
  }
  return current
}
