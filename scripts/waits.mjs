// Does a spec wait on a clock (docs/testing.md § Fail fast)?
//
//   node scripts/waits.mjs [checkout]
//
// A spec waits for the event, the promise or the state it needs, never for time
// to pass. This names every timed wait in a file under `e2e/` or `unit/` past
// the number scripts/waits.txt gives that file: the waits it still held when the
// check learnt to see them, one file a line with its count, sorted. The counts
// only shrink, so a file with fewer waits than its line says fails too.
// `checkout` is for unit/waits.spec.ts.
//
// A timed wait is
//
// - `waitForTimeout`, Playwright's sleep;
// - a `setTimeout` or `setImmediate` whose callback names the resolver of the
//   `new Promise` it is set in, so that time alone settles the promise;
// - `promisify` of either, or an import of `node:timers/promises`;
// - a loop that a clock or a count of frames ends, unless that end throws or
//   rejects (scripts/timed-loops.mjs says how each is read).
//
// So `test.setTimeout(ms)`, the runner's limit, is none, and neither is a timer
// whose callback does something else, such as throw the error under test. One or
// two frames waited out in a row, with no loop, are none either: they end on a
// picture drawn, and there is no number in them to raise. A frame of the held
// clock (`heldClock.frame()`) is stepped and not waited for, so a count of those
// is none; but a loop over it that reads `performance.now()` for its end is one,
// since `watch` and `until` (e2e/heldClockPage.ts) are the loops for that.
//
// Not seen:
//
// - a timer handed a resolver kept outside its promise, or one that is set
//   again and again (`setInterval`, a `setTimeout` that counts its turns);
// - a script given to the page as a string;
// - a condition on the clock that is handed over and not looped on here, to
//   `waitForFunction`, `expect.poll` or `advanceUntil`;
// - a loop that reads the time elsewhere: `new Date()`, an event's `timeStamp`,
//   `document.timeline`, `performance.now.bind(…)`, a clock or a frame helper
//   imported from another file or kept on an object, or the time an awaited
//   frame comes back with;
// - a loop left by something else than its condition or an `if`: a flag raised
//   at the deadline, a conditional expression, `&&`, a `switch`;
// - frames counted by something else than one more a turn: a list walked with
//   `for … of`, a callback inside a callback written out so many times.
//
// Named though it fails: a limit told otherwise than by a `throw` or a reject
// in its own branch or right after the loop, such as a value for the spec to
// refuse later. Written as a throw it says what never came.

import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { blank, closing, sources } from './source-text.mjs'
import { timedLoops } from './timed-loops.mjs'

const LIST = 'scripts/waits.txt'
const checkout = resolve(process.cwd(), process.argv[2] ?? '.')

/** The offset just past the type arguments that open at `at`, or `at` itself. */
function pastTypeArguments(code, at) {
  if (code[at] !== '<') return at
  let depth = 0
  for (let end = at; end < code.length; end++) {
    if (code[end] === '<') depth++
    // The `>` of an arrow in a function type closes nothing.
    else if (code[end] === '>' && code[end - 1] !== '=' && --depth === 0) return end + 1
  }
  return at
}

/** Every `new Promise(…)` in the blanked code: its range and the names of its
 * resolver and, where it takes one, its rejecter. */
function promisesIn(code) {
  const found = []
  for (const match of code.matchAll(/\bnew\s+Promise\s*/g)) {
    const open = pastTypeArguments(code, match.index + match[0].length)
    if (code[open] !== '(') continue
    const to = closing(code, open)
    const executor = /^\s*(?:async\s+)?(?:function\b\s*[\w$]*\s*)?\(?\s*([\w$]+)/.exec(code.slice(open + 1, to))
    if (!executor) continue
    // No bracket before the resolver, no second parameter after it.
    const list = executor[0].lastIndexOf('(')
    const first = open + 1 + list
    const rejecter = list < 0 ? null : /^\s*,\s*([\w$]+)/.exec(code.slice(first + 1 + firstArgument(code, first).length, to))
    found.push({ from: open, to, resolver: executor[1], rejecter: rejecter ? rejecter[1] : null })
  }
  return found
}

/** The first argument of the call whose `(` is at `open`. */
function firstArgument(code, open) {
  let depth = 0
  for (let at = open; at < code.length; at++) {
    if ('([{'.includes(code[at])) depth++
    else if (')]}'.includes(code[at])) depth--
    if (depth === 0 || (depth === 1 && code[at] === ',')) return code.slice(open + 1, at)
  }
  return code.slice(open + 1)
}

const names = (text, name) => new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(text)

/** The offset of every timed wait in `source`. */
function waitsIn(source) {
  const blanked = blank(source)
  const { code } = blanked
  const found = [...code.matchAll(/\bwaitForTimeout\b|\bpromisify\s*\(\s*set(?:Timeout|Immediate)\b/g)].map(
    (match) => match.index
  )
  const promises = promisesIn(code)
  for (const match of code.matchAll(/\bset(?:Timeout|Immediate)\s*\(/g)) {
    const callback = firstArgument(code, match.index + match[0].length - 1)
    const around = promises.filter(({ from, to }) => from < match.index && match.index < to)
    if (around.some(({ resolver }) => names(callback, resolver))) found.push(match.index)
  }
  // The module's name is a string, blanked in `code`: the keyword before it is
  // found there, the name in the source.
  for (const match of code.matchAll(/\b(?:from|(?:import|require)(?:\s*\()?)/g)) {
    const after = source.slice(match.index + match[0].length)
    if (/^\s*(['"])(?:node:)?timers\/promises\1/.test(after)) found.push(match.index)
  }
  found.push(...timedLoops(source, blanked, promises))
  return found.sort((a, b) => a - b)
}

const lines = readFileSync(join(checkout, LIST), 'utf8').split(/\r?\n/).filter(Boolean)
const listed = new Map(lines.map((line) => [line.replace(/ \d+$/, ''), Number(/ (\d+)$/.exec(line)?.[1] ?? 0)]))
const left = new Set(listed.keys())
let broken = 0
let old = 0

if ([...listed.values()].includes(0) || lines.some((line, at) => at > 0 && lines[at - 1].replace(/ .*/, '') >= line.replace(/ .*/, ''))) {
  console.error(`${LIST} is one file and its count a line, sorted, each once.`)
  broken++
}

for (const folder of ['e2e', 'unit']) {
  for (const path of sources(join(checkout, folder))) {
    const source = readFileSync(path, 'utf8')
    const waits = waitsIn(source)
    if (waits.length === 0) continue
    const file = relative(checkout, path).replace(/\\/g, '/')
    const allowed = listed.get(file) ?? 0
    left.delete(file)
    if (waits.length < allowed) {
      console.error(`${file} holds ${waits.length} of the ${allowed} timed waits on its line: lower the count in ${LIST}.`)
      broken++
    }
    if (waits.length <= allowed) {
      old += waits.length
      continue
    }
    if (allowed > 0) console.error(`${file} holds ${waits.length} timed waits, more than the ${allowed} of its line in ${LIST}:`)
    for (const at of waits) {
      const line = source.slice(0, at).split('\n').length
      console.error(`${file}:${line}  a timed wait: await the event, the promise or the state it waits for`)
      broken++
    }
  }
}

for (const file of left) {
  console.error(`${file} holds no timed wait any more: take its line off ${LIST}.`)
  broken++
}

console.log(`waits: ${old} timed waits in the ${listed.size} files of ${LIST}`)
process.exit(broken > 0 ? 1 : 0)
