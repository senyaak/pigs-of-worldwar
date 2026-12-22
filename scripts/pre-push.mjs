// The quick checks (scripts/verify.mjs) over what a push is about to publish.
// git runs it through .githooks/pre-push, which `npm install` switches on
// (package.json, "prepare").
//
// This repo is public, so CI is too late for one of them: a listing of the exe
// that CI finds is already on GitHub.
//
// The checks run over the pushed COMMIT, never over the working tree, which may
// hold a fix that was not committed or work that is not being pushed. The commit
// is checked out into _tmp/ for as long as they take: inside this checkout, so
// it finds this node_modules.
//
// git hands over the remote's name as the argument, and on stdin one line per
// ref: <local ref> <local commit> <remote ref> <remote commit>.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { verify } from './verify.mjs'

const remote = process.argv[2]
const DELETED = /^0+$/

// A hook inherits GIT_DIR and its kin, which would aim every git below, and the
// link check's, at the pushing checkout whatever folder it runs in.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env }).trim()

/** Whether the remote is missing any commit up to `commit`, by what was last fetched. */
const isNew = (commit) => git('rev-list', '-1', commit, '--not', `--remotes=${remote}`) !== ''

const pushed = readFileSync(0, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split(' ')[1])
const commits = [...new Set(pushed)].filter((commit) => !DELETED.test(commit) && isNew(commit))

let checkout = null
function removeCheckout() {
  if (checkout !== null) git('worktree', 'remove', '--force', checkout)
  checkout = null
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    removeCheckout()
    process.exit(130)
  })
}

let passed = true
for (const commit of commits) {
  console.log(`[pre-push] checking ${commit.slice(0, 8)}`)
  const path = join('_tmp', `pre-push-${commit.slice(0, 8)}-${process.pid}`)
  git('worktree', 'add', '--quiet', '--detach', path, commit)
  checkout = path
  try {
    passed = (await verify(path, env)) && passed
  } finally {
    removeCheckout()
  }
}

if (!passed) {
  console.error('\n[pre-push] nothing was pushed: fix what is named above, commit it, and push again.')
  process.exit(1)
}
