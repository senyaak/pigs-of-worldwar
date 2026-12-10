// `npm run e2e:locked -- <arguments>` hands every argument to Playwright
// whole (#225). The source is the script itself: `scripts/e2e-lock.mjs` starts
// Playwright through `scripts/playwright.mjs`, and before #225 it did so
// through a shell, which took the `|` of `-g "a|b"` for a pipe and ran nothing.
//
// The launcher is driven here as the lock script drives it, with an echo
// script standing in for Playwright's CLI: what the echo prints is exactly
// what the child was handed.

import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const launcher = pathToFileURL(path.resolve('scripts/playwright.mjs')).href

interface Handed {
  /** What the child received, or null when it printed nothing readable. */
  argv: string[] | null
  status: number | null
  err: string
}

/** The arguments the child started by `playwright(args)` received. */
function handed(args: string[]): Handed {
  const dir = mkdtempSync(path.join(tmpdir(), 'pow-playwright-args-'))
  try {
    const echo = path.join(dir, 'echo.mjs')
    writeFileSync(echo, 'process.stdout.write(JSON.stringify(process.argv.slice(2)))')
    const drive = [
      `import { playwright } from ${JSON.stringify(launcher)}`,
      `const run = playwright(${JSON.stringify(args)}, { entry: ${JSON.stringify(echo)} })`,
      `run.on('exit', (code) => process.exit(code ?? 1))`
    ].join('\n')
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', drive], {
      encoding: 'utf8'
    })
    const argv = run.stdout.startsWith('[') ? (JSON.parse(run.stdout) as string[]) : null
    return { argv, status: run.status, err: run.stderr }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// Each case is an argument as typed after `--`; the issue's R1 names them.
const whole: [string, string[]][] = [
  ['a -g pattern with a |', ['e2e/000/foundation.spec.ts', '-g', 'a|b']],
  ['an argument with a space', ['-g', 'a title with spaces']],
  ['an argument with a &', ['-g', 'this & that']],
  ['an argument with a >', ['-g', 'more > less']],
  ['plain arguments', ['test', '--project=e2e', 'e2e/000/foundation.spec.ts']]
]

for (const [name, args] of whole) {
  test(`hands Playwright ${name} whole`, { tag: '@nodata' }, () => {
    const run = handed(args)
    expect(run.argv, run.err).toEqual(args)
    expect(run.err).toBe('')
    expect(run.status).toBe(0)
  })
}
