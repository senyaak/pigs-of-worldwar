// The guard's rule about waiting in a subagent. What a subagent has read is
// kept in the prompt cache for five minutes after its last request, and each
// request starts them anew. A longer wait lets it go, and the next request pays
// for the whole context again: about twenty times what a look in between costs.
//
// Claude Code runs some calls of one message side by side and others one after
// another, with no request in between. So what counts is the time gone by since
// the message, with the wait that is about to begin: that is held to four
// minutes. guard.mjs asks this file; guard.md lists the rule.

import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { simpleCommands, splitEnv } from './shell.mjs'

export const LONGEST = 240
// A pause for a server to come up is no wait.
const SHORTEST = 30
const TAIL_BYTES = 1024 * 1024

const KEYWORDS = new Set(['do', 'then', 'else', '{', '(', '!', 'while', 'until', 'if'])
const SHELLS = new Set(['bash', 'sh'])
const RUNNERS = new Set([...SHELLS, 'node', 'python', 'py'])
const UNITS = { s: 1, m: 60, h: 3600, d: 86400 }

function seconds(word) {
  const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(word ?? '')
  return m ? Number(m[1]) * UNITS[m[2] || 's'] : null
}

// How often the loops of a command go round: `$(seq [a] b)`, `{a..b}`; null
// when nothing says it.
function rounds(command) {
  let times = 1
  let known = false
  for (const [, from, to, first, last] of command.matchAll(/\bseq\s+(?:(\d+)\s+)?(\d+)\s*[)`]|\{(\d+)\.\.(\d+)\}/g)) {
    known = true
    times = Math.max(times, Number(to ?? last) - Number(from ?? first ?? 1) + 1)
  }
  // `for size in 1 2 3`: one round for each word, when all are written out.
  if (!known) for (const [, list] of command.matchAll(/\bfor\s+\w+\s+in\s+([^;\n]+)/g)) {
    if (/[$`*]/.test(list)) return null
    known = true
    times = Math.max(times, list.trim().split(/\s+/).length)
  }
  return known ? times : null
}

// How long the command sleeps in all, in seconds: 0 when it does not, Infinity
// when only its condition ends it.
export function sleeps(command) {
  const calls = simpleCommands(command).map((words) => {
    let rest = splitEnv(words).rest
    while (KEYWORDS.has(rest[0])) rest = rest.slice(1)
    return rest
  })
  const loops = /(^|[\s;&|(])(for|while|until)\s/.test(command)
  let once = 0
  let all = 0
  for (const words of calls) {
    let limit = Infinity
    let rest = words
    if (rest[0] === 'timeout') {
      const at = rest.findIndex((word, i) => i > 0 && seconds(word) !== null && !['-k', '-s'].includes(rest[i - 1]))
      if (at === -1) continue
      limit = seconds(rest[at])
      rest = rest.slice(at + 1)
    }
    if (rest[0] === 'sleep') once += Math.min(limit, rest.slice(1).reduce((sum, word) => sum + (seconds(word) ?? 0), 0))
    else if (SHELLS.has(rest[0]) && /^-\w*c$/.test(rest[1] ?? '')) all += Math.min(limit, sleeps(rest[2] ?? ''))
    // a waiting script of one's own
    else if (/(^|[\\/])wait[\w-]*\.(sh|mjs|js|py)$/.test(RUNNERS.has(rest[0]) ? rest[1] : rest[0])) all += limit
    else if (rest[0] === 'gh' && (rest.includes('--watch') || (rest[1] === 'run' && rest[2] === 'watch'))) all += limit
  }
  if (once > 0) all += loops ? once * (rounds(command) ?? Infinity) : once
  return all
}

// How long a Bash call may keep the subagent waiting: what it sleeps, cut off
// by the call's own limit. In the background it keeps nobody.
export function waits(input, processEnv = {}) {
  if (typeof input?.command !== 'string' || input.run_in_background) return 0
  const limit = (Number(input.timeout) || Number(processEnv.BASH_DEFAULT_TIMEOUT_MS) || 120_000) / 1000
  const time = Math.min(sleeps(input.command), limit)
  return time < SHORTEST ? 0 : time
}

function lastLines(path) {
  const file = openSync(path, 'r')
  try {
    const { size } = fstatSync(file)
    const length = Math.min(size, TAIL_BYTES)
    const bytes = Buffer.alloc(length)
    readSync(file, bytes, 0, length, size - length)
    return bytes.toString('utf8').split('\n')
  } finally {
    closeSync(file)
  }
}

// How many seconds ago the message of this call was written, from the
// subagent's transcript; 0 when it does not hold the call yet, which is so when
// nothing was waited for before it.
export function sinceMessage(input, now) {
  if (!input.transcript_path || !input.tool_use_id) return 0
  // transcript_path is the session's; a subagent's own stands in a folder beside it
  const path = join(dirname(input.transcript_path), String(input.session_id), 'subagents', `agent-${input.agent_id}.jsonl`)
  let lines
  try {
    lines = lastLines(path)
  } catch {
    // not a failure: a guard that cannot see the message lets the call through
    return 0
  }
  const began = new Map()
  for (const line of lines) {
    if (!line.includes('"tool_use"')) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue // not a failure: the first line is cut, the last one half written
    }
    const calls = Array.isArray(row.message?.content) ? row.message.content.filter((part) => part.type === 'tool_use') : []
    if (calls.length === 0) continue
    if (!began.has(row.message.id)) began.set(row.message.id, Date.parse(row.timestamp))
    if (calls.some((call) => call.id === input.tool_use_id)) return Math.max(0, (now - began.get(row.message.id)) / 1000) || 0
  }
  return 0
}

export function waitReason(input, processEnv = {}, now = Date.now()) {
  if (!input.agent_id || input.tool_name !== 'Bash') return null
  const own = waits(input.tool_input, processEnv)
  if (own === 0) return null
  const why = 'After five minutes without a request the prompt cache is gone and your whole context is paid for again'
  const where = '(.claude/fleet/guard.md § Waiting in a subagent).'
  if (own > LONGEST) return `${why}: wait at most ${LONGEST / 60} minutes in one call (a timeout of ${LONGEST * 1000}), look, and wait again in your next message ${where}`
  if (sinceMessage(input, now) + own <= LONGEST) return null
  return `${why}. The calls before this one in your message have taken their time already, and with this wait it comes to more than ${LONGEST / 60} minutes. One wait a message: look at what the last one gave, then wait again in your next message ${where}`
}
