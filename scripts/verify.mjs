// The quick checks, all at once: a few seconds, no build and no tests.
//
//   npm run verify
//
// Each is its own npm script and CI runs each on its own; this runs them side
// by side over one checkout and prints the whole output of any that failed.
// scripts/pre-push.mjs runs the same list over the commit being pushed.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const CHECKS = ['boundaries', 'catches', 'listings', 'links', 'typecheck']

function runCheck(check, root, env) {
  return new Promise((done, failed) => {
    // npm is a .cmd on Windows, which only a shell starts; the name is one of
    // CHECKS, so there is nothing for the shell to misread.
    const child = spawn(`npm run --silent ${check}`, { cwd: root, env, shell: true })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', failed)
    child.on('close', (code) => done({ check, passed: code === 0, output }))
  })
}

/**
 * Runs the checks over the checkout at `root`, prints one line for each and
 * the output of those that failed, and says whether all passed. A check that
 * checkout's package.json does not have (an older commit) is named and skipped.
 */
export async function verify(root, env = process.env) {
  const { scripts = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  for (const check of CHECKS) if (!scripts[check]) console.log(`skipped  ${check} (not in this package.json)`)
  const results = await Promise.all(
    CHECKS.filter((check) => scripts[check]).map((check) => runCheck(check, root, env))
  )
  for (const { check, passed } of results) console.log(`${passed ? 'ok      ' : 'FAILED  '} ${check}`)
  for (const { check, passed, output } of results) if (!passed) console.error(`\n--- ${check}\n${output.trimEnd()}`)
  return results.every((result) => result.passed)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit((await verify(process.cwd())) ? 0 : 1)
}
