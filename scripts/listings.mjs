// Does a comment carry a listing of the exe (docs/fleet/project.md § Repos)?
//
//   node scripts/listings.mjs [allowance] [root...]
//
// This repo is public: it carries the exe's behaviour in words, the numbers
// the code needs, and citations, never a listing. A listing here is either
//
// - two or more consecutive comment lines that each begin with an exe
//   address, or
// - a fenced block (```) in a comment that holds such a line.
//
// A line begins with an exe address when its text, after the comment marker,
// opens with one laid out as a listing's column: 6 to 8 hex digits, at least
// one of them a decimal digit, then a colon or a space (`48c010  mov ...`); or
// `0x` and 6 to 8 hex digits, then two spaces or a tab. `0x48c010: the gate`
// and `0x48c010) and ...` are how prose cites an address, and pass.
//
// The listings already in the tree are in the allowance file, one
// `<path> <count>` line per file. A file over its count fails, and so does one
// under it: the count only goes down, and the change that clears a listing
// lowers its line in the same commit. Both arguments are for
// unit/listings.spec.ts; the paths are relative to the working directory.

import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { blank, sources } from './source-text.mjs'

const allowance = process.argv[2] ?? 'scripts/listings.allow'
const roots = process.argv.length > 3 ? process.argv.slice(3) : ['src', 'e2e', 'unit']

const ADDRESS = /^(?:(?=[0-9a-fA-F]*[0-9])[0-9a-fA-F]{6,8}[:\s]|0x[0-9a-fA-F]{6,8}:?(?: {2,}|\t))/
const FENCE = /^```/

/**
 * Every line of `source` that is a comment from its first character to its
 * last, as line number (1-based) → its text with the comment marker and the
 * leading space taken off. A comment after code on the same line is not one.
 */
function commentLines(source) {
  const { comments } = blank(source)
  const lines = new Map()
  for (const { at, text } of comments) {
    const lineStart = source.lastIndexOf('\n', at - 1) + 1
    const first = source.slice(0, at).split('\n').length
    const ownLine = source.slice(lineStart, at).trim() === ''
    text.split('\n').forEach((raw, index) => {
      if (index === 0 && !ownLine) return
      const bare = raw
        .replace(/\r$/, '')
        .replace(/\*\/\s*$/, '')
        .replace(/^\s*(?:\/\/+|\/\*+|\*+)?\s*/, '')
      lines.set(first + index, bare)
    })
  }
  return lines
}

/** The listings in `source`: the line each starts on, and how many lines it is. */
function listingsIn(source) {
  const lines = commentLines(source)
  const found = []
  let fence = null
  let run = null
  const endRun = () => {
    if (run !== null && run.length >= 2) found.push(run)
    run = null
  }
  // A fence ends at its closing line, or unclosed where the comment ends.
  const endFence = () => {
    if (fence !== null && fence.address) found.push({ from: fence.from, length: fence.length })
    fence = null
  }
  for (const number of [...lines.keys()].sort((a, b) => a - b)) {
    const text = lines.get(number)
    if (fence !== null && !lines.has(number - 1)) endFence()
    if (FENCE.test(text)) {
      endRun()
      if (fence === null) fence = { from: number, length: 1, address: false }
      else {
        fence.length++
        endFence()
      }
      continue
    }
    if (fence !== null) {
      fence.length++
      fence.address ||= ADDRESS.test(text)
      continue
    }
    if (!ADDRESS.test(text)) {
      endRun()
      continue
    }
    if (run !== null && run.from + run.length === number) run.length++
    else {
      endRun()
      run = { from: number, length: 1 }
    }
  }
  endRun()
  endFence()
  return found.sort((a, b) => a.from - b.from)
}

/** The allowance file as path → count. */
function allowed(path) {
  const counts = new Map()
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const content = line.replace(/#.*/, '').trim()
    if (content === '') continue
    const match = /^(\S+)\s+(\d+)$/.exec(content)
    if (match === null) throw new Error(`${path}: not a "<path> <count>" line: ${line}`)
    counts.set(match[1], Number(match[2]))
  }
  return counts
}

const allow = allowed(allowance)
const counts = new Map()
let broken = 0
let total = 0

for (const root of roots) {
  if (!existsSync(root)) throw new Error(`no such root: ${root}`)
  for (const file of sources(resolve(root))) {
    const where = relative(process.cwd(), file).replace(/\\/g, '/')
    const listings = listingsIn(readFileSync(file, 'utf8'))
    if (listings.length === 0) continue
    counts.set(where, listings.length)
    total += listings.length
    const ceiling = allow.get(where) ?? 0
    if (listings.length <= ceiling) continue
    for (const { from, length } of listings) {
      console.error(`${where}:${from}  a listing of the exe, ${length} lines`)
    }
    console.error(`${where}: ${listings.length} listings, over the ${ceiling} allowed`)
    broken++
  }
}

for (const [where, ceiling] of allow) {
  const count = counts.get(where) ?? 0
  if (count >= ceiling) continue
  console.error(`${where}: ${count} listings under the ${ceiling} allowed: lower its line in ${allowance}`)
  broken++
}

if (broken > 0) {
  console.error(
    '  Say what the exe does in words and cite the note and the address (docs/fleet/project.md § Repos).\n'
  )
}
console.log(`listings: ${total} in ${counts.size} files`)
process.exit(broken > 0 ? 1 : 0)
