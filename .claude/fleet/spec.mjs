// The behaviour specs and their tests, held together by codes.
//
//   node .claude/fleet/spec.mjs sync                 give new scenarios a code, put the
//                                                    right place into every citation, rewrite
//                                                    the list of unbuilt scenarios
//   node .claude/fleet/spec.mjs check [--base <ref>] [--json]
//                                                    what is broken (exit 1), and which
//                                                    scenarios have a test
//
// The format is .claude/rules/specs.md; the front matter of
// docs/fleet/project.md may say `specs: <dir>` (default docs/spec),
// `specTodos: <dir>` (where sync writes the unbuilt scenarios as `it.todo`;
// without it none are written) and `specRunner: vitest | node | globals`.
//
// `sync` changes nothing at all while a citation or a code is ambiguous.

import { spawnSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { fileAt, place, readCitations, readSpecs, specConfig, specsAt } from './spec-read.mjs'

const LETTERS = 'abcdefghjkmnpqrstvwxyz'
const DIGITS = '23456789'
const TODO_FILE = '.todo.test.'
const HEADER = '// Written by `node .claude/fleet/spec.mjs sync`: the scenarios no test cites yet.'

// Five characters, a letter first and a digit among them, so it is never a
// word; nothing in it looks like another character.
export function newCode(taken, random = randomInt) {
  for (;;) {
    const pick = (set) => set[random(set.length)]
    const rest = Array.from({ length: 4 }, () => pick(LETTERS + DIGITS))
    const code = pick(LETTERS) + rest.join('')
    if (/\d/.test(code) && !taken.has(code)) {
      taken.add(code)
      return code
    }
  }
}

const cite = (s) => `${place(s)}#${s.code}`
const at = (x) => `${x.path}:${x.line}`

export function load(project) {
  const config = specConfig(project)
  const { files, drafts } = readSpecs(project, config.dir)
  const scenarios = files.flatMap((f) => f.scenarios)
  return { project, config, files, drafts, scenarios, citations: scenarios.length ? readCitations(project, config) : [] }
}

function index(scenarios) {
  const byCode = new Map()
  const byPlace = new Map()
  for (const s of scenarios) {
    if (s.code) byCode.set(s.code, [...(byCode.get(s.code) ?? []), s])
    byPlace.set(place(s), [...(byPlace.get(place(s)) ?? []), s])
  }
  return { byCode, byPlace }
}

// The scenario a citation means: by its code, or, without one, by its place.
const target = (c, { byCode, byPlace }) => (c.code ? byCode.get(c.code) : byPlace.get(`${c.file}:r${c.r}s${c.s}`))?.[0]

// What no command can settle: a person has to say which one is meant.
export function ambiguities({ files, drafts, scenarios, citations }) {
  const problems = []
  const maps = index(scenarios)
  const list = (found) => found.map(at).join(', ')
  for (const [code, found] of maps.byCode) {
    if (found.length > 1) problems.push(`#${code} is on ${found.length} scenarios (${list(found)}): take it off the copy`)
  }
  for (const [where, found] of maps.byPlace) if (found.length > 1) problems.push(`${where} is there ${found.length} times (${list(found)})`)
  for (const { path, requirements, scenarios: own } of files) {
    requirements.forEach(({ r, line }, i) => {
      if (r !== i + 1) problems.push(`${path}:${line}: R${r} stands where R${i + 1} is due`)
    })
    const last = new Map()
    for (const s of own) {
      const parts = s.s.split('.').map(Number)
      const n = parts.pop()
      const parent = [s.r, ...parts].join('.')
      const due = (last.get(parent) ?? 0) + 1
      if (n !== due) problems.push(`${at(s)}: S${s.s} stands where S${[...parts, due].join('.')} is due`)
      last.set(parent, n)
    }
  }
  for (const s of drafts.flatMap((d) => d.scenarios)) if (s.code) problems.push(`${at(s)}: a draft's scenario has no code until the draft is checked`)
  for (const c of citations) if (!target(c, maps)) problems.push(`${at(c)}: ${c.raw} names no scenario`)
  return problems
}

// The files of unbuilt scenarios, as path → text; one for each area.
export function todoFiles({ config, scenarios, citations }) {
  const out = new Map()
  if (!config.todos) return out
  const maps = index(scenarios)
  const cited = new Set(citations.map((c) => target(c, maps)))
  const open = new Map()
  for (const s of scenarios) if (!cited.has(s)) open.set(s.file.split('/')[0], [...(open.get(s.file.split('/')[0]) ?? []), s])
  const start = { vitest: "import { it } from 'vitest'\n\n", node: "import { it } from 'node:test'\n\n", globals: '' }[config.runner]
  const ext = config.runner === 'node' ? 'mjs' : 'ts'
  const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  for (const [area, list] of open) {
    out.set(`${config.todos}/${area}${TODO_FILE}${ext}`, `${HEADER}\n${start}${list.map((s) => `it.todo(${quote(`${cite(s)} ${s.text}`)})\n`).join('')}`)
  }
  return out
}

// The todo files on disk: only those sync wrote.
function writtenTodos({ project, config }) {
  const dir = config.todos && join(project, config.todos)
  if (!dir || !existsSync(dir)) return new Map()
  return new Map(
    readdirSync(dir)
      .filter((f) => f.includes(TODO_FILE))
      .map((f) => [`${config.todos}/${f}`, readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n')])
      .filter(([, text]) => text.startsWith(HEADER)),
  )
}

// What `sync` would put right.
export function unsynced(state) {
  const out = []
  const maps = index(state.scenarios)
  for (const s of state.scenarios) if (!s.code) out.push(`${at(s)}: ${place(s)} has no code`)
  for (const c of state.citations) {
    const s = target(c, maps)
    if (!s?.code) continue
    if (c.raw !== cite(s)) out.push(`${at(c)}: ${c.raw} is ${cite(s)} now`)
  }
  if (!out.length) {
    const [want, have] = [todoFiles(state), writtenTodos(state)]
    for (const path of new Set([...want.keys(), ...have.keys()])) if (want.get(path) !== have.get(path)) out.push(`${path}: not what the specs say`)
  }
  return out
}

export function sync(project, random) {
  const state = load(project)
  const problems = ambiguities(state)
  if (problems.length) return { problems, changed: [] }
  const changed = []
  const save = (path, text) => {
    mkdirSync(dirname(join(project, path)), { recursive: true })
    writeFileSync(join(project, path), text)
    changed.push(path)
  }

  // a code named only in the history of another branch cannot be seen here;
  // `check` finds the clash once the two are merged
  const taken = new Set([...state.scenarios, ...state.citations].map((x) => x.code).filter(Boolean))
  for (const { path, scenarios } of state.files) {
    const fresh = scenarios.filter((s) => !s.code)
    if (!fresh.length) continue
    const text = readFileSync(join(project, path), 'utf8').split('\n')
    for (const s of fresh) {
      s.code = newCode(taken, random)
      text[s.line - 1] = text[s.line - 1].replace(/^(\s*- \*\*S[\d.]+\*\*)/, `$1 \`#${s.code}\``)
    }
    save(path, text.join('\n'))
  }

  const maps = index(state.scenarios)
  for (const path of new Set(state.citations.map((c) => c.path))) {
    const old = readFileSync(join(project, path), 'utf8')
    let text = old
    // from the end, so an earlier citation keeps its index
    for (const c of state.citations.filter((x) => x.path === path).reverse()) {
      text = text.slice(0, c.index) + cite(target(c, maps)) + text.slice(c.index + c.raw.length)
    }
    if (text !== old) save(path, text)
  }

  const [want, have] = [todoFiles(state), writtenTodos(state)]
  for (const [path, text] of want) if (have.get(path) !== text) save(path, text)
  for (const path of have.keys()) {
    if (want.has(path)) continue
    rmSync(join(project, path))
    changed.push(path)
  }
  return { problems: [], changed }
}

// Each scenario as built (a test cites it), todo (only an it.todo does) or none.
export function coverage({ scenarios, citations }) {
  const maps = index(scenarios)
  return scenarios.map((s) => {
    const own = citations.filter((c) => target(c, maps) === s)
    const tests = [...new Set(own.filter((c) => !c.todo).map((c) => c.path))]
    return { id: place(s), code: s.code ?? null, text: s.text, spec: s.path, line: s.line, state: tests.length ? 'test' : own.length ? 'todo' : 'none', tests }
  })
}

// Scenarios whose words changed since `ref` while no file citing them did.
export function reworded({ project, config, scenarios, citations }, ref) {
  const git = (...args) => {
    const r = spawnSync('git', ['-C', project, ...args], { encoding: 'utf8' })
    return r.status === 0 ? r.stdout.trim() : null
  }
  const base = git('merge-base', 'HEAD', ref)
  if (!base) return null
  const before = new Map(specsAt(project, base, config.dir).flatMap((f) => f.scenarios).filter((s) => s.code).map((s) => [s.code, s.text]))
  const maps = index(scenarios)
  // a renumbered place is not a changed test
  const body = (text) => text?.replace(/\r\n/g, '\n').replace(/:r\d+s[\d.]+#/g, ':#')
  const touched = new Map()
  const changed = (path) => {
    if (!touched.has(path)) touched.set(path, body(fileAt(project, base, path)) !== body(readFileSync(join(project, path), 'utf8')))
    return touched.get(path)
  }
  return scenarios.filter((s) => {
    if (!s.code || !before.has(s.code) || before.get(s.code) === s.text) return false
    const tests = citations.filter((c) => !c.todo && target(c, maps) === s)
    return tests.length > 0 && !tests.some((c) => changed(c.path))
  })
}

function table(rows) {
  const areas = new Map()
  for (const row of rows) {
    const area = row.id.split(/[/:]/)[0]
    const n = areas.get(area) ?? { test: 0, todo: 0, none: 0 }
    n[row.state]++
    areas.set(area, n)
  }
  return [...areas].map(([area, n]) => `  ${area}: ${n.test + n.todo + n.none} scenarios, ${n.test} with a test, ${n.todo} todo, ${n.none} with neither`)
}

function check(project, { base, json }) {
  const state = load(project)
  const errors = [...ambiguities(state), ...unsynced(state)]
  const rows = coverage(state)
  const ref = base ?? (state.config.base && `origin/${state.config.base}`)
  const words = ref ? reworded(state, ref) : []
  if (words === null && base) errors.push(`--base ${base}: no common commit with it`)
  const warnings = (words ?? []).map((s) => `${at(s)}: ${cite(s)} says something else than at ${ref}, and none of its tests changed`)
  if (json) console.log(JSON.stringify({ errors, warnings, drafts: state.drafts.length, scenarios: rows }, null, 2))
  else {
    for (const e of errors) console.log(e)
    for (const w of warnings) console.log(`warning: ${w}`)
    if (!rows.length) console.log(`no scenarios under ${state.config.dir}/`)
    for (const line of table(rows)) console.log(line)
    if (state.drafts.length) console.log(`  ${state.drafts.length} draft file(s) not counted: the owner has not read them`)
    if (errors.length) console.log(`${errors.length} problem(s); \`node .claude/fleet/spec.mjs sync\` settles codes, places and the todo files`)
  }
  return errors.length ? 1 : 0
}

export function main(argv, project = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')) {
  const [command, ...args] = argv
  if (command === 'sync') {
    const { problems, changed } = sync(project)
    for (const p of problems) console.log(p)
    for (const c of changed) console.log(`  wrote ${c}`)
    console.log(problems.length ? `${problems.length} problem(s) to settle first; nothing was changed` : `${changed.length} file(s) changed`)
    return problems.length ? 1 : 0
  }
  if (command === 'check') {
    const i = args.indexOf('--base')
    return check(project, { base: i < 0 ? undefined : args[i + 1], json: args.includes('--json') })
  }
  console.error('usage: spec.mjs sync | check [--base <ref>] [--json]')
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
