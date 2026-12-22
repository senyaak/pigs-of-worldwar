// The loops of a source that wait for time to pass, for scripts/waits.mjs.
//
// A loop is a `while`, a `for` or a `do`, or a function that names itself: the
// one that hands itself to `requestAnimationFrame` until it is done. It waits
// for time when what ends it is
//
// - a clock: `performance.now()` or `Date.now()` compared with `<`, `>`, `<=`
//   or `>=`, straight, through a function of the file (`const late = () => …`),
//   through a variable the loop itself sets, or as the time a frame is handed;
// - a count of frames: a loop that awaits a `requestAnimationFrame` on each
//   turn and compares what each turn adds one to.
//
// The end is read in the loop's own condition and in every `if` of its body
// that leaves it: a `break`, a `return`, the promise's resolver, or the branch
// that does not go on beside one that does.
//
// A deadline that fails the test is no wait (docs/testing.md § Fail fast): the
// branch it leads to throws or rejects, whatever else happens in it. For a loop
// that runs into its own condition that is the statement right after it, a
// `throw`, or an `if` over what the loop was still waiting for that throws.

const CLOCK = /(?<![\w$])(?:performance|Date)\s*\.\s*now(?![\w$])/
/** `<`, `>`, `<=`, `>=`, and neither an arrow nor a shift. */
const ORDER = /(?<![<>=])[<>]=?(?![<>])/
const COMPARISON = /(?<![<>=])[<>]=?(?![<>])|[=!]==?/
const NAME = /[A-Za-z_$][\w$]*/y

const escaped = (name) => name.replace(/[$.]/g, '\\$&')
const mentions = (text, name) => new RegExp(`(?<![\\w$.])${escaped(name)}(?![\\w$])`).test(text)
const skipSpace = (code, at) => {
  while (at < code.length && /\s/.test(code[at])) at++
  return at
}
const wordAt = (code, at) => {
  NAME.lastIndex = at
  const match = NAME.exec(code)
  return match ? match[0] : ''
}

/** The offset of the first of `ends` outside every bracket from `at` on, or of
 * the bracket that closes around `at`. */
function until(code, at, ends) {
  let depth = 0
  for (; at < code.length; at++) {
    if (depth === 0 && ends.includes(code[at])) return at
    if ('([{'.includes(code[at])) depth++
    else if (')]}'.includes(code[at]) && --depth < 0) return at
  }
  return at
}

/** The offset just past the bracket that closes the one at `open`. */
const closing = (code, open) => until(code, open + 1, '') + 1

/** Does an expression that has come to a line's end at `at` go on below it? */
function goesOnBelow(code, at) {
  let back = at - 1
  while (back >= 0 && /\s/.test(code[back])) back--
  if (/[=+\-*/%&|<>?:,.(!~^]/.test(code[back]) && !/\+\+|--/.test(code.slice(back - 1, back + 1))) return true
  const next = skipSpace(code, at)
  return /[=*/%&|<>?:,.)\]"]/.test(code[next] ?? '') || /^[+-](?![+-])/.test(code.slice(next, next + 2))
}

function expressionEnd(code, at) {
  for (;;) {
    at = until(code, at, ';\n')
    if (code[at] !== '\n' || !goesOnBelow(code, at)) return at
    at++
  }
}

/** The statement that starts at or after `at`: what kind it is, its range and
 * the parts of it this file reads. */
function statementAt(code, at) {
  const from = skipSpace(code, at)
  const word = wordAt(code, from)
  const head = () => {
    const open = code.indexOf('(', from)
    return { open, close: closing(code, open) }
  }
  if (code[from] === '{') return { kind: 'block', from, to: closing(code, from) }
  if (word === 'if') {
    const { open, close } = head()
    const then = statementAt(code, close)
    let next = skipSpace(code, then.to)
    if (code[next] === ';') next = skipSpace(code, next + 1)
    const otherwise = wordAt(code, next) === 'else' ? statementAt(code, next + 4) : null
    return { kind: 'if', from, to: (otherwise ?? then).to, condition: [open + 1, close - 1], then, otherwise }
  }
  if (word === 'while' || word === 'for') {
    const { open, close } = head()
    const body = statementAt(code, close)
    let condition = [open + 1, close - 1]
    let update = null
    if (word === 'for') {
      const first = until(code, open + 1, ';')
      const second = until(code, first + 1, ';')
      // `for (const one of all)` has no condition: its list ends it.
      condition = code[first] === ';' ? [first + 1, second] : null
      if (condition) update = [second + 1, close - 1]
    }
    return { kind: 'loop', from, to: body.to, condition, update, body }
  }
  if (word === 'do') {
    const body = statementAt(code, from + 2)
    const open = code.indexOf('(', body.to)
    const close = closing(code, open)
    return { kind: 'loop', from, to: close, condition: [open + 1, close - 1], update: null, body }
  }
  if (word === 'try') {
    let to = closing(code, code.indexOf('{', from))
    for (;;) {
      const next = skipSpace(code, to)
      if (!/^(?:catch|finally)$/.test(wordAt(code, next))) return { kind: 'other', from, to }
      to = closing(code, code.indexOf('{', next))
    }
  }
  return { kind: 'other', from, to: expressionEnd(code, from) }
}

/** The statements that stand in a row in `statement`: a block's, or itself. */
function* row(code, statement) {
  if (statement.kind !== 'block') {
    yield statement
    return
  }
  let at = statement.from + 1
  for (;;) {
    at = skipSpace(code, at)
    while (code[at] === ';') at = skipSpace(code, at + 1)
    if (at >= statement.to - 1) return
    const one = statementAt(code, at)
    yield one
    // A bracket out of place would hold this at one offset for good.
    at = Math.max(one.to, at + 1)
  }
}

/** The range of the innermost `{…}` around `at`, or of the whole source. */
function blockAround(code, at) {
  let depth = 0
  for (let open = at - 1; open >= 0; open--) {
    if (code[open] === '}') depth++
    else if (code[open] === '{' && --depth < 0) return { from: open, to: closing(code, open) }
  }
  return { from: 0, to: code.length }
}

/** The body of the arrow function whose parameters start at `at`, if one does:
 * its range and its first parameter. */
function arrowAt(code, at) {
  let from = skipSpace(code, at)
  if (wordAt(code, from) === 'async') from = skipSpace(code, from + 5)
  let end = from + wordAt(code, from).length
  let first = wordAt(code, from)
  if (code[from] === '(') {
    end = closing(code, from)
    first = wordAt(code, skipSpace(code, from + 1))
  } else if (end === from) return null
  end = skipSpace(code, end)
  if (code[end] === ':') {
    while (end < code.length && !/^(?:=>|[;\n])/.test(code.slice(end, end + 2))) {
      end = '({['.includes(code[end]) ? closing(code, end) : end + 1
    }
  }
  if (code.slice(end, end + 2) !== '=>') return null
  const body = skipSpace(code, end + 2)
  return { from: body, to: code[body] === '{' ? closing(code, body) : until(code, body, ',;\n'), first }
}

/** Every function of the file with a name: where it can be called, its body. */
function namedFunctions(code) {
  const found = []
  for (const match of code.matchAll(/(?<![\w$.])(?:const|let|var)\s+([\w$]+)\s*(?::[^=;\n]*(?:=>[^=;\n]*)*)?=(?![=>])/g)) {
    const at = match.index + match[0].length
    const arrow = arrowAt(code, at)
    if (!arrow) continue
    if (code[arrow.from] !== '{') arrow.to = expressionEnd(code, arrow.from)
    found.push({ name: match[1], ...arrow, scope: blockAround(code, match.index) })
  }
  for (const match of code.matchAll(/(?<![\w$.])function\s*\*?\s*([\w$]+)\s*(?:<[^(]*>)?\(/g)) {
    const open = match.index + match[0].length - 1
    // The first brace that is not of the return type's own.
    let from = closing(code, open)
    for (;;) {
      from = code.indexOf('{', from)
      if (from < 0 || !/[:<|&,]\s*$/.test(code.slice(open, from))) break
      from = closing(code, from)
    }
    if (from < 0) continue
    const first = wordAt(code, skipSpace(code, open + 1))
    found.push({ name: match[1], from, to: closing(code, from), first, scope: blockAround(code, match.index) })
  }
  return found
}

/** What `await` is given when it is a frame and nothing else. */
const FRAME = /^(?:[\w$.]+\s*\.\s*evaluate\s*\(\s*(?:async\s*)?\(\s*\)\s*=>\s*)?(?:[^?{}]*\?[^:{}]*:\s*)?new\s+Promise\b/
const isFrame = (text) =>
  FRAME.test(text.trim()) && /(?<![\w$])requestAnimationFrame\b/.test(text) && !/\b(?:const|let|if|return)\b/.test(text)

/** A function's body as the one expression it returns or awaits, or as it stands. */
const returned = (code, { from, to }) =>
  code[from] === '{' ? code.slice(from + 1, to - 1).trim().replace(/^(?:return\b\s*)?(?:await\b)?/, '') : code.slice(from, to)

/** The blanked code with a `"` for every character of a string, so that a line
 * that ends in one does not read as cut short. */
function solid(source, { code, comments }) {
  const out = code.split('')
  let at = 0
  for (const comment of [...comments, { at: source.length, text: '' }]) {
    for (; at < comment.at; at++) if (code[at] === ' ' && !/\s/.test(source[at])) out[at] = '"'
    at = comment.at + comment.text.length
  }
  return out.join('')
}

/**
 * The offset of the comparison that ends each loop of `source` that waits for
 * time. `blanked` is what `blank` (scripts/source-text.mjs) made of it, and
 * `promises` the `new Promise(…)`s in it, with the names of their resolver and
 * of their rejecter.
 */
export function timedLoops(source, blanked, promises) {
  if (!CLOCK.test(blanked.code) && !/(?<![\w$])requestAnimationFrame\b/.test(blanked.code)) return []
  const code = solid(source, blanked)
  const functions = namedFunctions(code)
  const inScope = (one, at) => one.scope.from <= at && at < one.scope.to

  /** 'clock' for an expression that is a time, 'verdict' for one that compares
   * a time, null for any other. `live` are the names already known. */
  const reads = (text, at, live) => {
    const known = (name) => live.get(name) ?? null
    let verdict = false
    let clock = false
    const rest = text
      .replace(/(?<![\w$])await\b|[\w$.]+\s*\.\s*evaluate\s*\(\s*\(\s*\)\s*=>/g, ' (')
      .replace(new RegExp(`(?:window\\s*\\.\\s*)?${CLOCK.source}\\s*\\(\\s*\\)`, 'g'), () => ((clock = true), '0'))
      .replace(/(?<![\w$.])([A-Za-z_$][\w$]*)(\s*\([^()]*\))?/g, (whole, name, call) => {
        const kind = call === undefined ? known(name) : clockCall(name, at)
        if (kind === 'clock') clock = true
        if (kind === 'verdict') verdict = true
        return kind ? '0' : whole
      })
      .replace(/(?<![\w$.])(?:Math\s*\.\s*\w+|Number)\s*\(/g, '(')
    if (verdict) return 'verdict'
    if (!clock || /=>|[{[]|[\w$]\s*\(/.test(rest)) return null
    return ORDER.test(rest) ? 'verdict' : 'clock'
  }

  /** The same for a call of a function of the file. */
  const kinds = new Map()
  const clockCall = (name, at) => {
    const one = functions.filter((each) => each.name === name && inScope(each, at)).pop()
    if (!one) return null
    if (!kinds.has(one)) {
      kinds.set(one, null)
      kinds.set(one, reads(returned(code, one), one.from, new Map()))
    }
    return kinds.get(one)
  }

  const isFrameCall = (text, at) => {
    const call = /^\s*([\w$]+)\s*\(/.exec(text)
    return call !== null && functions.some((one) => one.name === call[1] && inScope(one, at) && isFrame(returned(code, one)))
  }

  /** The loops, innermost last. */
  const loops = []
  for (const match of code.matchAll(/(?<![\w$.])(?:while|for|do)(?=\s*[({\s])/g)) {
    // `for await (…)` ends with what it reads.
    if (!/^(?:while|for)\s*\(|^do\b/.test(code.slice(match.index))) continue
    // The `while` that closes a `do` was read with it.
    if (loops.some((one) => one.condition && one.condition[0] > match.index && match.index >= one.body.to)) continue
    loops.push(statementAt(code, match.index))
  }
  for (const one of functions) {
    if (!mentions(code.slice(one.from, one.to), one.name)) continue
    const body = statementAt(code, one.from)
    loops.push({ kind: 'self', from: one.from, to: one.to, condition: null, update: null, body, name: one.name, first: one.first })
  }
  loops.sort((a, b) => a.from - b.from)

  /** The bodies of the functions, named or not: an `if` in one of them leaves
   * that function and no loop around it. */
  const bodies = [...code.matchAll(/=>\s*\{|(?<![\w$.])function\b[^{]*\{/g)].map((match) => {
    const from = match.index + match[0].length - 1
    return { from, to: closing(code, from) }
  })
  const around = (ranges, at) => ranges.filter(({ from, to }) => from <= at && at < to).pop()

  const found = []
  for (const loop of loops) {
    const text = code.slice(loop.from, loop.to)
    const own = (at) => {
      const body = around(bodies, at)
      return around(loops, at) === loop && (body === undefined || body.from <= loop.from)
    }

    // The clock's names in this loop: what it sets, and the time of its frame.
    const live = new Map()
    if (loop.name && loop.first && new RegExp(`requestAnimationFrame\\s*\\(\\s*${escaped(loop.name)}\\s*\\)`).test(text)) {
      live.set(loop.first, 'clock')
    }
    for (const set of text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?::\s*[\w$ |]+)?=(?![=>])/g)) {
      const at = loop.from + set.index + set[0].length
      const kind = reads(code.slice(at, Math.min(until(code, at, ',;'), expressionEnd(code, at))), at, live)
      if (kind) live.set(set[1], kind)
    }

    // What each turn adds one to, when a turn is a frame.
    const framed = loop.name
      ? new RegExp(`requestAnimationFrame\\s*\\(\\s*(?:\\(\\s*\\)\\s*=>\\s*)?${escaped(loop.name)}\\b`).test(text)
      : [...text.matchAll(/(?<![\w$.])await\b/g)].some((match) => {
          const at = loop.from + match.index + match[0].length
          const given = code.slice(at, expressionEnd(code, at))
          return own(at) && (isFrame(given) || isFrameCall(given, at))
        })
    /** The counters, and those of them that count down. */
    const counters = new Set()
    const down = new Set()
    if (framed) {
      const step = /([\w$][\w$.]*)\s*(?:\+\+|--|[+-]=\s*1\b)|(?:\+\+|--)\s*([\w$][\w$.]*)/g
      const stepped = (part) => [...part.matchAll(step)].map((one) => one[1] ?? one[2])
      if (loop.update) for (const name of stepped(code.slice(...loop.update))) counters.add(name)
      // An `if` above that leaves the turn early makes it a count of what was
      // found, unless that `if` is the count's own end.
      const early = []
      for (const one of row(code, loop.body)) {
        const line = code.slice(one.from, one.to).trim()
        if (one.kind === 'if' && /(?<![\w$.])(?:return|continue|break)\b/.test(line)) early.push(code.slice(...one.condition))
        if (one.kind !== 'other') continue
        const pushed = /^([\w$][\w$.]*)\s*\.\s*push\s*\(/.exec(line)
        const names = pushed ? [`${pushed[1]}.length`] : line.replace(step, '') === '' ? stepped(line) : []
        for (const name of names) if (early.every((condition) => mentions(condition, name))) counters.add(name)
      }
    }
    for (const name of counters) if (new RegExp(`${escaped(name)}\\s*-|--\\s*${escaped(name)}(?![\\w$])`).test(text)) down.add(name)
    /** Does it compare a counter, or step one and compare it in one: `n-- > 0`?
     * A count up against 0 or 1 asks whether this is the first turn. */
    const counted = (part) =>
      /--/.test(part) ||
      (COMPARISON.test(part) &&
        (/\+\+/.test(part) ||
          [...counters].some(
            (name) => mentions(part, name) && (down.has(name) || !/(?<![\w$.])[01](?![\w$.])/.test(part))
          )))

    const parts = (condition) => condition.split(/&&|\|\||\?\?|[?:]/)
    const timed = (part) => {
      for (const [name, kind] of live) if (kind === 'verdict' && mentions(part, name)) return true
      for (const one of part.matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)) if (clockCall(one[1], loop.from) === 'verdict') return true
      const flat = part.replace(/=>/g, '  ')
      if (ORDER.test(flat)) {
        if (CLOCK.test(part)) return true
        for (const name of live.keys()) if (mentions(part, name)) return true
        for (const one of part.matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)) if (clockCall(one[1], loop.from) === 'clock') return true
      }
      return framed && counted(flat)
    }
    const isTimed = (condition) => parts(condition).some(timed)

    const outside = promises.filter(({ from, to }) => from < loop.from && loop.from < to)
    const calls = (names) => `(?:${names.map(escaped).join('|')})\\s*\\(`
    const settles = new RegExp(`(?<![\\w$.])${calls(['resolve', ...outside.map(({ resolver }) => resolver)])}`)
    const rejects = new RegExp(`^(?:return\\s+)?(?:void\\s+)?(?:throw\\b|${calls(['reject', ...outside.flatMap(({ rejecter }) => rejecter ?? [])])})`)
    const throws = (statement) =>
      statement !== null &&
      [...row(code, statement)].some((one) =>
        one.kind === 'if' ? throws(one.then) && throws(one.otherwise) : rejects.test(code.slice(one.from, one.to))
      )
    const goesOn = (part) => (loop.name ? mentions(part, loop.name) : /(?<![\w$.])continue\b/.test(part))

    const leaves = (part) => /(?<![\w$.])(?:break|return)\b/.test(part) || settles.test(part)
    const next = statementAt(code, loop.to + (code[loop.to] === ';' ? 1 : 0))

    const waits = []
    if (loop.condition && isTimed(code.slice(...loop.condition))) {
      const flat = (part) => part.replace(/\s+/g, '')
      const missing = code.slice(...loop.condition).split('&&').filter((part) => !isTimed(part)).map(flat).join('&&')
      const failed =
        throws(next) ||
        (next.kind === 'if' && throws(next.then) &&
          (isTimed(code.slice(...next.condition)) || (missing !== '' && flat(code.slice(...next.condition)) === missing)))
      if (!failed) waits.push(skipSpace(code, loop.condition[0]))
    }

    for (const match of text.matchAll(/(?<![\w$.])if(?=\s*\()/g)) {
      const at = loop.from + match.index
      const one = statementAt(code, at)
      if (!isTimed(code.slice(...one.condition))) continue
      const read = (part) => (part ? code.slice(part.from, part.to) : '')
      const [then, otherwise] = [read(one.then), read(one.otherwise)]
      if (!own(at) && !(loop.name && around(loops, at) === loop && (goesOn(then) || goesOn(otherwise)))) continue
      let end = null
      if (goesOn(then)) {
        // The end is what runs instead: the other branch, or what follows.
        end = one.otherwise ?? { kind: 'block', from: one.to - 1, to: blockAround(code, at).to }
        if (goesOn(read(end)) || !(loop.name || leaves(read(end)))) end = null
      } else if (leaves(then) || goesOn(otherwise)) end = one.then
      else if (leaves(otherwise)) end = one.otherwise
      if (end === null || throws(end)) continue
      // A `break` lands on the statement after the loop.
      if (!loop.name && /(?<![\w$.])break\b/.test(read(end)) && throws(next)) continue
      waits.push(skipSpace(code, one.condition[0]))
    }
    if (waits.length > 0) found.push(Math.min(...waits))
  }
  return found
}
