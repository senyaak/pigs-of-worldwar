// The hook git runs before a push (.githooks/pre-push), through a real `git push`
// from a throwaway repo to a throwaway remote. The five checks are stand-ins
// that fail when `src/verdict.txt` says so: what each really checks is its own
// spec's. What is held here is that a push goes out or stays by the COMMIT it
// publishes, whatever the working tree says (scripts/pre-push.mjs).

import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CARRIED = ['.githooks/pre-push', 'scripts/pre-push.mjs', 'scripts/verify.mjs']
const CHECK = `
if (require('node:fs').readFileSync('src/verdict.txt', 'utf8').includes('bad')) {
  console.error('src/verdict.txt is bad')
  process.exit(1)
}
`

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Spec',
  GIT_AUTHOR_EMAIL: 'spec@example.com',
  GIT_COMMITTER_NAME: 'Spec',
  GIT_COMMITTER_EMAIL: 'spec@example.com'
}

let home: string
let repo: string

const git = (...args: string[]): string => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' })

const verdict = (text: string): void => writeFileSync(path.join(repo, 'src', 'verdict.txt'), text)

function commit(text: string): void {
  verdict(text)
  git('add', 'src/verdict.txt')
  git('commit', '--quiet', '-m', text)
}

function push(...args: string[]): { status: number | null; said: string } {
  const run = spawnSync('git', ['push', 'origin', ...args], { cwd: repo, env, encoding: 'utf8' })
  return { status: run.status, said: run.stdout + run.stderr }
}

const published = (): string => git('ls-remote', 'origin', 'refs/heads/work').split('\t')[0]
const head = (): string => git('rev-parse', 'HEAD').trim()

test.beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'pow-pre-push-'))
  repo = path.join(home, 'repo')
  mkdirSync(path.join(repo, 'src'), { recursive: true })
  for (const file of CARRIED) cpSync(file, path.join(repo, file))
  writeFileSync(path.join(repo, '.gitignore'), '_tmp/\n')
  writeFileSync(path.join(repo, 'check.cjs'), CHECK)
  const checks = ['boundaries', 'catches', 'listings', 'links', 'typecheck']
  const scripts = Object.fromEntries(checks.map((name) => [name, 'node check.cjs']))
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'fixture', scripts }))
  git('init', '--quiet', '--initial-branch=work')
  git('init', '--quiet', '--bare', path.join(home, 'remote.git'))
  git('remote', 'add', 'origin', path.join(home, 'remote.git'))
  git('config', 'core.hooksPath', '.githooks')
  git('add', '.gitignore', 'check.cjs', 'package.json', ...CARRIED)
  commit('good')
})

test.afterEach(() => rmSync(home, { recursive: true, force: true }))

test('a commit that fails a check is not pushed, though the tree is mended', { tag: '@nodata' }, () => {
  commit('bad')
  verdict('good again, not committed')

  const { status, said } = push('work')

  expect(status).not.toBe(0)
  expect(said).toContain('FAILED   listings')
  expect(said).toContain('src/verdict.txt is bad')
  expect(published()).toBe('')
  expect(readdirSync(path.join(repo, '_tmp'))).toEqual([])
})

test('a commit that passes is pushed, though the tree is broken', { tag: '@nodata' }, () => {
  verdict('bad, not committed')

  const { status, said } = push('work')

  expect(said).toContain('ok       listings')
  expect(status).toBe(0)
  expect(published()).toBe(head())
  expect(readdirSync(path.join(repo, '_tmp'))).toEqual([])
})

test('a push that publishes no commit is not checked', { tag: '@nodata' }, () => {
  push('work')

  const again = push('work:refs/heads/copy')
  const gone = push('--delete', 'copy')

  expect(again.status).toBe(0)
  expect(gone.status).toBe(0)
  expect(again.said + gone.said).not.toContain('[pre-push]')
})
