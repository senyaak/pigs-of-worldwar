// One log per session, even when two sessions begin in the same second
// (issue #199). Not the original's: the exe has no session log; this is the
// remake's own tooling, and the rule is play's "каждая сессия свой файл"
// (src/main/telemetry.ts) — a later session never wipes an earlier one's lines.

import { expect, test } from '@playwright/test'
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openSessionLog } from '../src/main/sessionLog'

test('two sessions begun in one second keep a log each', { tag: '@nodata' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pow-session-log-'))
  try {
    const second = new Date('2026-12-10T12:34:56.000Z')
    const first = openSessionLog(dir, second)
    appendFileSync(first, '[failure] the first session: its own line\n')
    const later = openSessionLog(dir, new Date(second.getTime() + 400))
    appendFileSync(later, '[failure] the later session: its own line\n')

    expect(later).not.toBe(first)
    // docs/facts/failures.md: a later session in the same second takes `-2`
    expect(path.basename(later)).toBe('telemetry-2026-12-10T12-34-56-2.log')
    expect(readdirSync(dir).sort()).toEqual([path.basename(first), path.basename(later)].sort())
    const firstText = readFileSync(first, 'utf8')
    const laterText = readFileSync(later, 'utf8')
    expect(firstText).toContain('[failure] the first session: its own line')
    expect(firstText).not.toContain('the later session')
    expect(laterText).toContain('[failure] the later session: its own line')
    expect(laterText).not.toContain('the first session')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a session alone keeps the name of the second it began', { tag: '@nodata' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pow-session-log-'))
  try {
    const file = openSessionLog(dir, new Date('2026-12-10T12:34:56.789Z'))
    // docs/facts/failures.md: the log is `_tmp/telemetry-<start>.log`
    expect(path.basename(file)).toBe('telemetry-2026-12-10T12-34-56.log')
    expect(readFileSync(file, 'utf8')).toBe('# session 2026-12-10T12:34:56.789Z\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
