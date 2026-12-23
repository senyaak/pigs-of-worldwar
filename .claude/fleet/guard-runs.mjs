// The guard's rules about runs: a heavy run goes through the project's queue,
// and a test run's output is not cut on its way out. guard.mjs asks this file;
// guard.md lists the rules.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { frontMatter, PROJECT_FILE } from './doctor.mjs'
import { pipelines, splitEnv } from './shell.mjs'

// The commands the project keeps for its queue, from the front matter of
// docs/fleet/project.md: `queued: [<pattern> => <what to run instead>, …]`.
export function queuedRuns(dir) {
  let entries
  try {
    const path = join(dir, PROJECT_FILE)
    if (!existsSync(path)) return []
    entries = frontMatter(readFileSync(path, 'utf8'))?.queued
  } catch {
    // not a failure: a guard that cannot read its rules lets the call through
    return []
  }
  if (!Array.isArray(entries)) return []
  return entries
    .map((entry) => entry.split('=>').map((side) => side.trim()))
    .filter(([pattern, instead]) => pattern && instead)
    .map(([pattern, instead]) => ({ pattern: pattern.split(/\s+/).map(glob), instead }))
}

// `*` stands for anything inside one word; the rest is taken as written.
const glob = (word) => new RegExp(`^${word.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)

// Whether the pattern's words stand in the command in that order, others
// between them or not: options come in any number and place.
function matches(pattern, words) {
  let next = 0
  for (const word of words) if (next < pattern.length && pattern[next].test(word)) next++
  return next === pattern.length
}

const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn'])
const TEST_SCRIPT = /(^|[:._-])(test|tests|e2e)($|[:._-])/
const TEST_TOOLS = new Set(['vitest', 'jest', 'mocha', 'pytest'])
const TEST_SUBCOMMANDS = { playwright: ['test'], ng: ['test', 'e2e'], cargo: ['test', 'nextest'], go: ['test'], dotnet: ['test'] }

const toolName = (word) => word.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|ps1)$/i, '')

// What comes before the tool itself: `npx`, `time`, `timeout 60`, `python -m`.
function unwrap(words) {
  let rest = words
  for (;;) {
    const name = toolName(rest[0] ?? '')
    let skip = 0
    if (name === 'npx' || name === 'time') skip = 1
    else if (name === 'timeout') skip = 1 + rest.slice(1).findIndex((word) => !word.startsWith('-')) + 1
    else if (/^(python[\d.]*|py)$/.test(name) && rest[1] === '-m') skip = 2
    if (skip === 0) return rest
    rest = rest.slice(skip)
    while (rest[0]?.startsWith('-')) rest = rest.slice(1)
  }
}

export function isTestRun(words) {
  const rest = unwrap(splitEnv(words).rest)
  const name = toolName(rest[0] ?? '')
  const args = rest.slice(1)
  if (PACKAGE_MANAGERS.has(name)) {
    const own = args.includes('--') ? args.slice(0, args.indexOf('--')) : args
    const run = own.findIndex((word) => word === 'run' || word === 'run-script')
    if (run !== -1) return own.slice(run + 1).some((word) => !word.startsWith('-') && TEST_SCRIPT.test(word))
    return own.some((word) => word === 'test' || word === 't')
  }
  if (name === 'node') return args.includes('--test')
  return TEST_TOOLS.has(name) || (TEST_SUBCOMMANDS[name]?.includes(args.find((word) => !/^[-+]/.test(word))) ?? false)
}

// `tail`, `head`, and PowerShell's Select-Object with a count.
function cuts(words) {
  const name = toolName(words[0] ?? '').toLowerCase()
  if (name === 'tail' || name === 'head') return true
  return (name === 'select-object' || name === 'select') && words.some((word) => /^-(first|last|skip)/i.test(word))
}

const keeps = (words) => ['tee', 'tee-object'].includes(toolName(words[0] ?? '').toLowerCase())

export function runReasons(command, dir) {
  const reasons = []
  const queued = dir ? queuedRuns(dir) : []
  for (const pipeline of pipelines(command)) {
    for (const words of pipeline) {
      const run = queued.find(({ pattern }) => matches(pattern, splitEnv(words).rest))
      if (run) reasons.push(`This run waits its turn in the project's queue, so two sessions never run it at once: ${run.instead} (docs/fleet/project.md § Verify).`)
    }
    const test = pipeline.findIndex(isTestRun)
    if (test === -1) continue
    const cut = pipeline.findIndex((words, i) => i > test && cuts(words))
    if (cut !== -1 && !pipeline.slice(test + 1, cut).some(keeps)) {
      reasons.push('A cut hides the error that matters and costs a second run: write the test run to a file (> _tmp/run.log 2>&1) and read the file (.claude/rules/running-tests.md).')
    }
  }
  return reasons
}
