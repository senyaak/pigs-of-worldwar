// Where one session's log is opened: a file in `dir` named by the second the
// session began. No Electron here, so a spec can open one in a folder of its
// own; which folder is the telemetry's (src/main/telemetry.ts).
//
// Two sessions can begin in the same second — worktrees or test runs launched
// side by side — so the name is TAKEN, never overwritten: the file is created
// only if it is not there, and a session that finds its second's name taken
// gets `-2`, `-3`, … after it. Every session keeps its own lines (#199).

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/** Open this session's log in `dir`, begun at `now`, and return its path. */
export function openSessionLog(dir: string, now: Date): string {
  mkdirSync(dir, { recursive: true })
  const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-')
  for (let n = 1; ; n++) {
    const file = path.join(dir, n === 1 ? `telemetry-${stamp}.log` : `telemetry-${stamp}-${n}.log`)
    try {
      writeFileSync(file, `# session ${now.toISOString()}\n`, { flag: 'wx' })
      return file
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      // not a failure: another session began in this second and holds the
      // name; the next number is tried.
    }
  }
}
