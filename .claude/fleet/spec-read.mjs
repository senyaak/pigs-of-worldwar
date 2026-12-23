// Reading a project's behaviour specs and the tests that cite them; spec.mjs is
// the command on top of it. The format is .claude/rules/specs.md.
//
// A scenario has a place (`cast:r2s3`: area or area/file, requirement,
// scenario) and a code (`#k7f3q`). The place moves when the file is edited; the
// code never does, so a citation is resolved by its code and its place is only
// checked against it.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { frontMatter, PROJECT_FILE } from './doctor.mjs'

export const RUNNERS = ['vitest', 'node', 'globals']
// Only in a draft's file name: an agent wrote it and nobody has checked it.
const DRAFT = /_draft(_from_fleet)?$/
const SCENARIO = /^(\s*- \*\*S(\d+(?:\.\d+)*)\.\*\*)(?: `#([a-z0-9]+)`)?(?: (.*))?$/
const CITATION = /(?<![\w/-])([a-z][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)?):r(\d+)s(\d+(?:\.\d+)*)(?:#([a-z0-9]+))?(?![a-z0-9#])/g

export const lines = (text) => text.replace(/\r\n/g, '\n').split('\n')
export const place = (s) => `${s.file}:r${s.r}s${s.s}`

// Where the specs are and how unbuilt scenarios are listed, from project.md.
export function specConfig(project) {
  const path = join(project, PROJECT_FILE)
  const meta = (existsSync(path) && frontMatter(readFileSync(path, 'utf8'))) || {}
  const runner = meta.specRunner ?? 'vitest'
  if (!RUNNERS.includes(runner)) throw new Error(`${PROJECT_FILE}: specRunner is ${runner}; it is one of ${RUNNERS.join(', ')}`)
  const clean = (dir) => dir?.replace(/\\/g, '/').replace(/^\.\/|\/+$/g, '')
  return { dir: clean(meta.specs) ?? 'docs/spec', todos: clean(meta.specTodos), runner, base: meta.base }
}

// One spec file → its requirements and scenarios. `file` is the id it is cited
// by, `path` its path in the repo.
export function parseSpec(text, file, path) {
  const requirements = []
  const scenarios = []
  let fenced = false
  let r = null
  let open = null
  lines(text).forEach((line, i) => {
    if (/^\s*```/.test(line)) fenced = !fenced
    if (fenced) return
    if (/^#{1,2} /.test(line)) {
      const m = /^## R(\d+)\./.exec(line)
      r = m ? Number(m[1]) : null
      open = null
      if (m) requirements.push({ r, line: i + 1 })
      return
    }
    const m = SCENARIO.exec(line)
    if (m && r !== null) {
      open = { file, path, r, s: m[2], code: m[3], line: i + 1, text: (m[4] ?? '').trim() }
      scenarios.push(open)
    } else if (open && /^\s+\S/.test(line) && !/^\s*[-*] /.test(line)) open.text += ` ${line.trim()}`
    else open = null
  })
  for (const s of scenarios) s.text = s.text.replace(/\s+/g, ' ').trim()
  return { file, path, requirements, scenarios }
}

// Every spec file, as { files, drafts }: `<dir>/<area>/<name>.md`, the index
// (README.md) apart. The file named as its area is cited by the area alone.
export function readSpecs(project, dir) {
  const files = []
  const drafts = []
  const root = join(project, dir)
  if (!existsSync(root)) return { files, drafts }
  for (const area of readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    for (const name of readdirSync(join(root, area)).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
      const stem = name.slice(0, -3)
      const path = `${dir}/${area}/${name}`
      const id = stem === area ? area : `${area}/${stem.replace(DRAFT, '')}`
      const spec = parseSpec(readFileSync(join(root, area, name), 'utf8'), id, path)
      ;(DRAFT.test(stem) ? drafts : files).push(spec)
    }
  }
  return { files, drafts }
}

// The citations in one file. A todo is a scenario named but not built: the
// citation stands in the name of an `it.todo(…)`.
export function parseCitations(text, path) {
  const out = []
  for (const m of text.matchAll(CITATION)) {
    const before = text.slice(Math.max(0, m.index - 80), m.index)
    out.push({
      path,
      line: text.slice(0, m.index).split('\n').length,
      index: m.index,
      raw: m[0],
      file: m[1],
      r: Number(m[2]),
      s: m[3],
      code: m[4],
      todo: /\.todo\(\s*(\/\/[^\n]*\n\s*)*['"`]?$/.test(before),
    })
  }
  return out
}

// Every citation in the files git tracks or would track. Markdown and Claude's
// own files are prose about scenarios, not tests of them.
export function readCitations(project, { dir, todos }) {
  const skip = [dir, '.claude', ...(todos ? [todos] : [])]
  const found = spawnSync(
    'git',
    ['-C', project, 'grep', '-lIzE', '--untracked', ':r[0-9]+s[0-9]+', '--', '.', ':(exclude,glob)**/*.md', ...skip.map((p) => `:(exclude)${p}`)],
    { encoding: 'utf8', maxBuffer: 1 << 26 },
  )
  // Exit 1 is the answer "none"; only a status past that is a failure.
  if (found.status === null || found.status > 1) throw new Error(`git grep failed (exit ${found.status}): ${found.stderr}`)
  return found.stdout.split('\0').filter(Boolean).sort()
    .flatMap((path) => parseCitations(readFileSync(join(project, path), 'utf8'), path))
}

// A file as it was at a commit, or null when it was not there.
export function fileAt(project, commit, path) {
  const shown = spawnSync('git', ['-C', project, 'show', `${commit}:${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 })
  return shown.status === 0 ? shown.stdout : null
}

// The spec files as they were at a commit.
export function specsAt(project, commit, dir) {
  const names = execFileSync('git', ['-C', project, 'ls-tree', '-r', '-z', '--name-only', commit, '--', dir], { encoding: 'utf8' })
  return names.split('\0').filter((n) => n.endsWith('.md')).map((path) => parseSpec(fileAt(project, commit, path) ?? '', path, path))
}
