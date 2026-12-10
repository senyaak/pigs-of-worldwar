// The guard over exe listings in comments (`npm run listings`), run as CI runs
// it, against fixtures. What it holds the tree to is docs/fleet/project.md
// § Repos: this repo carries citations, never a listing; what counts as one —
// two consecutive comment lines that begin with an exe address, or a fenced
// block of such lines — and the allowance whose count only goes down are
// issue #152's acceptance.

import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const SCRIPT = path.resolve('scripts/listings.mjs')

interface Run {
  status: number | null
  out: string
  err: string
}

/** The guard over `src/one.ts` holding `source`, with `allowance` as its allowance file. */
function guard(source: string, allowance = ''): Run {
  const dir = mkdtempSync(path.join(tmpdir(), 'pow-listings-'))
  try {
    mkdirSync(path.join(dir, 'src'))
    writeFileSync(path.join(dir, 'src', 'one.ts'), source)
    writeFileSync(path.join(dir, 'allow'), allowance)
    const run = spawnSync(process.execPath, [SCRIPT, 'allow', 'src'], { cwd: dir, encoding: 'utf8' })
    return { status: run.status, out: run.stdout, err: run.stderr }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const passes = (name: string, source: string): void => {
  test(`passes ${name}`, { tag: '@nodata' }, () => {
    const run = guard(source)
    expect(run.err).toBe('')
    expect(run.status).toBe(0)
    expect(run.out).toContain('listings: 0 in 0 files')
  })
}

const fails = (name: string, source: string, line: number): void => {
  test(`fails ${name}`, { tag: '@nodata' }, () => {
    const run = guard(source)
    expect(run.status).toBe(1)
    expect(run.err).toContain(`src/one.ts:${line}  a listing of the exe`)
  })
}

// A listing: consecutive comment lines that each open with an address. Every
// fixture is made up — its addresses and its text are placeholders, never a
// line of the exe or a reading of one (CLAUDE.md: this repo carries no listing).
fails('two line comments that open with an address', '// 400100  a\n// 400110  b\n', 1)
fails('a listing inside a doc comment', '/**\n * 400100  a\n * 400110  b\n */\n', 2)
fails('a listing in a bare block comment', 'a()\n/*\n400100  mov eax, 1\n400110  ret\n*/\n', 3)
fails('an address with a colon', '// 400100: mov eax, 1\n// 400104: ret\n', 1)
fails('eight digits with leading zeros', '// 00400100  mov eax, 1\n// 00400105  ret\n', 1)
fails('0x addresses laid out as a column', '// 0x400100  mov eax, 1\n// 0x400105  ret\n', 1)
fails('a listing further down a file', 'const a = 1\n\n// prose first\n// 400100  a\n// 400110  b\n', 4)

// A fenced block in a comment that holds an address line, even one.
fails('a fence holding one address line', '// ```\n// 400100  a\n// ```\n', 1)
fails('a fence with lines between its addresses', '// ```\n// 40fff3  a\n//         b\n// 410000  c\n// ```\n', 1)
fails('a fence left unclosed', '// ```\n// 400100  a\n\nconst b = 1\n', 1)

// Citations, which this repo carries, are not a listing.
passes('one address line', '// 400100  a\nconst b = 1\n')
passes('address lines with a blank comment line between', '// 400100  a\n//\n// 400110  b\n')
passes('prose wrapping onto an address', '// the first (0x400100,\n// 0x400110) and the second\n// 0x400120, its arm\n')
passes('prose citing an address with a colon', '// 0x400100: the first, in words.\n// 0x400200: the second, in words.\n')
passes('an address after code', 'const a = 1 // 400100  a\nconst b = 2 // 400110  b\n')
passes('address lines in a string', 'const s = `\n400100  a\n400110  b\n`\n')
passes('a fence with no address in it', '// ```\n// 100 ALPHA   104 GAMMA\n// 101 BETA    105 DELTA\n// ```\n')
passes('hex-lettered words', '// facade  a word\n// deface  another\n')

test('a listing the allowance names passes and is counted', { tag: '@nodata' }, () => {
  const run = guard('// 400100  a\n// 400110  b\n', 'src/one.ts 1\n')
  expect(run.err).toBe('')
  expect(run.status).toBe(0)
  expect(run.out).toContain('listings: 1 in 1 files')
})

test('a listing over the allowance fails and names every listing', { tag: '@nodata' }, () => {
  const run = guard('// 400100  a\n// 400110  b\nconst c = 1\n// 400120  d\n// 400130  e\n', 'src/one.ts 1\n')
  expect(run.status).toBe(1)
  expect(run.err).toContain('src/one.ts:1  a listing')
  expect(run.err).toContain('src/one.ts:4  a listing')
  expect(run.err).toContain('2 listings, over the 1 allowed')
})

test('under the allowance fails until its line is lowered', { tag: '@nodata' }, () => {
  const run = guard('// 400100  a\nconst c = 1\n', 'src/one.ts 1\n')
  expect(run.status).toBe(1)
  expect(run.err).toContain('0 listings under the 1 allowed: lower its line')
})

test('the allowance takes comments and blank lines', { tag: '@nodata' }, () => {
  const run = guard('// 400100  a\n// 400110  b\n', '# what is there today\n\nsrc/one.ts 1  # the header\n')
  expect(run.err).toBe('')
  expect(run.status).toBe(0)
})
