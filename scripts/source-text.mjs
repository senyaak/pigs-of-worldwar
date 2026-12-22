// The source text of the repo's own TypeScript and JavaScript, for the guards
// that read it (scripts/catches.mjs, scripts/listings.mjs, scripts/waits.mjs).
//
// TypeScript 7 ships no parser to a script, so a guard blanks strings,
// comments and regex literals here and reads what is left, or reads the
// comments it was handed back.

import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const WORD_BEFORE_REGEX = /\b(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/

/**
 * The source with every string, comment and regex body replaced by spaces, so
 * offsets and line numbers still hold, and the comments as `{ at, text }`.
 * A template literal's `${…}` stays code.
 */
export function blank(source) {
  const out = source.split('')
  const comments = []
  const clear = (from, to) => {
    for (let at = from; at < to; at++) if (out[at] !== '\n') out[at] = ' '
  }
  /** Brace depth of each template's open `${`, innermost last. */
  const templates = []
  let depth = 0
  let at = 0

  const template = () => {
    const from = at
    while (at < source.length) {
      if (source[at] === '\\') at += 2
      else if (source[at] === '`') {
        at++
        clear(from, at)
        return
      } else if (source[at] === '$' && source[at + 1] === '{') {
        clear(from, at)
        at += 2
        templates.push(depth)
        depth++
        return
      } else at++
    }
    clear(from, at)
  }

  /** What the last code before `at` was decides whether a `/` opens a regex. */
  const regexCanStart = () => {
    let back = at - 1
    while (back >= 0 && /\s/.test(out[back])) back--
    if (back < 0) return true
    if (/[(,=:[!&|?{};+\-*%<>~^]/.test(out[back])) return true
    let start = back
    while (start > 0 && /\w/.test(out[start - 1])) start--
    return WORD_BEFORE_REGEX.test(out.slice(start, back + 1).join(''))
  }

  while (at < source.length) {
    const char = source[at]
    const next = source[at + 1]
    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', at)
      const to = end < 0 ? source.length : end
      comments.push({ at, text: source.slice(at, to) })
      clear(at, to)
      at = to
    } else if (char === '/' && next === '*') {
      const end = source.indexOf('*/', at + 2)
      const to = end < 0 ? source.length : end + 2
      comments.push({ at, text: source.slice(at, to) })
      clear(at, to)
      at = to
    } else if (char === '"' || char === "'") {
      const from = at
      at++
      while (at < source.length && source[at] !== char && source[at] !== '\n') {
        at += source[at] === '\\' ? 2 : 1
      }
      at++
      clear(from, at)
    } else if (char === '`') {
      at++
      template()
    } else if (char === '/' && regexCanStart()) {
      const from = at
      at++
      let inClass = false
      while (at < source.length && source[at] !== '\n' && (inClass || source[at] !== '/')) {
        if (source[at] === '\\') at++
        else if (source[at] === '[') inClass = true
        else if (source[at] === ']') inClass = false
        at++
      }
      at++
      clear(from, at)
    } else {
      if (char === '{') depth++
      else if (char === '}') {
        depth--
        if (templates.length > 0 && templates[templates.length - 1] === depth) {
          templates.pop()
          at++
          template()
          continue
        }
      }
      at++
    }
  }
  return { code: out.join(''), comments }
}

/** The offset just past the bracket that closes the one at `open` in blanked code. */
export function closing(code, open) {
  const pairs = { '{': '}', '(': ')' }
  const opener = code[open]
  const closer = pairs[opener]
  let depth = 0
  for (let at = open; at < code.length; at++) {
    if (code[at] === opener) depth++
    else if (code[at] === closer && --depth === 0) return at + 1
  }
  return code.length
}

/** Every script and TypeScript file under `dir`, at any depth. */
export function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.(ts|tsx|mts|cts|js|mjs|cjs)$/.test(entry.name)) yield path
  }
}
