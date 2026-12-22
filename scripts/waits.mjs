// Does a spec wait on a clock (docs/testing.md § Fail fast)?
//
//   node scripts/waits.mjs [checkout]
//
// A spec waits for the event, the promise or the state it needs, never for time
// to pass. This names every timed wait in a file under `e2e/` or `unit/` that is
// not in scripts/waits.txt, the files that still hold one from before the check:
// one a line, sorted. That list only shrinks, so a file on it with no wait left
// fails too. `checkout` is for unit/waits.spec.ts.
//
// A timed wait is
//
// - `waitForTimeout`, Playwright's sleep;
// - a `setTimeout` or `setImmediate` whose callback names the resolver of the
//   `new Promise` it is set in, so that time alone settles the promise;
// - `promisify` of either, or an import of `node:timers/promises`.
//
// So `test.setTimeout(ms)`, the runner's limit, is none, and neither is a timer
// whose callback does something else, such as throw the error under test.
//
// Not seen: a loop that runs until `performance.now()` or a count of frames has
// gone by, a timer handed a resolver kept outside its promise, and a script
// given to the page as a string.

import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { blank, closing, sources } from './source-text.mjs'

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

/** Every `new Promise(…)` in the blanked code: its range and its resolver's name. */
function promisesIn(code) {
  const found = []
  for (const match of code.matchAll(/\bnew\s+Promise\s*/g)) {
    const open = pastTypeArguments(code, match.index + match[0].length)
    if (code[open] !== '(') continue
    const to = closing(code, open)
    const executor = /^\s*(?:async\s+)?(?:function\b\s*[\w$]*\s*)?\(?\s*([\w$]+)/.exec(code.slice(open + 1, to))
    if (executor) found.push({ from: open, to, resolver: executor[1] })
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
  const { code } = blank(source)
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
  return found.sort((a, b) => a - b)
}

const listed = readFileSync(join(checkout, LIST), 'utf8').split(/\r?\n/).filter(Boolean)
const left = new Set(listed)
let broken = 0
let old = 0

if (listed.some((file, at) => at > 0 && listed[at - 1] >= file)) {
  console.error(`${LIST} is one file a line, sorted, each once.`)
  broken++
}

for (const folder of ['e2e', 'unit']) {
  for (const path of sources(join(checkout, folder))) {
    const source = readFileSync(path, 'utf8')
    const waits = waitsIn(source)
    if (waits.length === 0) continue
    const file = relative(checkout, path).replace(/\\/g, '/')
    if (listed.includes(file)) {
      left.delete(file)
      old += waits.length
      continue
    }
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

console.log(`waits: ${old} timed waits in the ${listed.length} files of ${LIST}`)
process.exit(broken > 0 ? 1 : 0)
