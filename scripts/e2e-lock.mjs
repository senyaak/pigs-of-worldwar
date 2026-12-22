// One e2e run at a time on this machine, whichever checkout it comes from,
// first come first served.
//
//   npm run e2e:locked -- <spec files or playwright arguments>
//
// Every e2e run launches Electron with a 3D scene against the one installed
// game, and the suite's timeouts are short on purpose (docs/testing.md). Five
// fleet slots running it at once make each other miss frames and time out, and
// a red run that is only the machine being busy costs a whole review round.
// So the e2e project runs under a lock in the game folder, which every slot and
// the main checkout share; the unit suite needs no lock and runs freely.
//
// The lock is a directory holding who took it (scripts/lock.mjs); a holder whose
// process is gone, or that has held it too long, is cleared. Those who wait
// stand in a line beside it (scripts/line.mjs), and only the first takes it.
// Waiting happens here, inside Node, so the caller never needs a shell sleep.

import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { playwright } from './playwright.mjs'
import { underLock } from './under-lock.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')

await underLock({
  folder: resolve(repo, '..'),
  checkout: repo,
  start: () => playwright(['test', '--project=e2e', ...process.argv.slice(2)], { cwd: repo })
})
