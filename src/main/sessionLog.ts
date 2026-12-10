// Where one session's log is opened: a file in `dir` named by the second the
// session began. No Electron here, so a spec can open one in a folder of its
// own; which folder is the telemetry's (src/main/telemetry.ts).

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/** Open this session's log in `dir`, begun at `now`, and return its path. */
export function openSessionLog(dir: string, now: Date): string {
  mkdirSync(dir, { recursive: true })
  const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-')
  const file = path.join(dir, `telemetry-${stamp}.log`)
  writeFileSync(file, `# session ${now.toISOString()}\n`)
  return file
}
