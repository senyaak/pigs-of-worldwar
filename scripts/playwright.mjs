// Starts the project's own Playwright with the arguments as given, each one
// whole.
//
// Playwright's CLI is run by this Node, with no shell between: a shell would
// take a `|` in a `-g "a|b"` for a pipe, and split at a space, a `&` or a `>`
// (#225). `npx` would need that shell on Windows, where it is a `.cmd`.

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')

/**
 * Runs `playwright <args>` in `cwd` and returns the child. `entry` stands in
 * for Playwright's CLI script, so a spec can see what the child is handed.
 */
export function playwright(args, { cwd, stdio = 'inherit', entry = cli } = {}) {
  return spawn(process.execPath, [entry, ...args], { cwd, stdio, shell: false })
}
