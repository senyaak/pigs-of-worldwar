// The quick checks (scripts/verify.mjs) over what a push is about to publish.
// git runs it through .githooks/pre-push, which `npm install` switches on
// (package.json, "prepare").
//
// This repo is public, so CI is too late for one of them: a listing of the exe
// that CI finds is already on GitHub. It is public in every commit a push
// carries, not only in the last, so `listings` runs over each; the other checks
// are about the state the branch is left in and run over its last commit.
//
// What is checked is the COMMIT, never the working tree, which may hold a fix
// that was not committed or work that is not being pushed. It is checked out
// into _tmp/ for as long as the checks take: inside this checkout, so it finds
// this node_modules.
//
// git hands over the remote's name (or its path, when it has none) as the
// argument, and on stdin one line per ref:
// <local ref> <local commit> <remote ref> <remote commit>.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { report, runChecks } from './verify.mjs'

const DELETED = /^0+$/

// A hook inherits GIT_DIR and its kin, which would aim every git below, and the
// link check's, at the pushing checkout whatever folder it runs in.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env }).trim()
const lines = (text) => text.split('\n').filter(Boolean)

// What is out already, by what was last fetched: on this remote, or on any when
// the push names a path git keeps no branches of.
const remote = process.argv[2]
const published = lines(git('remote')).includes(remote) ? `--remotes=${remote}` : '--remotes'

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

const seen = new Set()
const listed = []
let passed = true

const listingFailed = (results) => results.some((result) => result.check === 'listings' && !result.passed)

/** All the checks over the last of `commits`, newest first, and `listings` over the rest. */
async function check([last, ...earlier]) {
  console.log(`[pre-push] checking ${last.slice(0, 8)}, and ${earlier.length} commit(s) under it for listings`)
  const path = join('_tmp', `pre-push-${last.slice(0, 8)}-${process.pid}`)
  git('worktree', 'add', '--quiet', '--detach', path, last)
  checkout = path
  try {
    const results = await runChecks(path, { env })
    report(results)
    if (results.some((result) => !result.passed)) passed = false
    if (listingFailed(results)) listed.push(last)
    for (const commit of earlier) {
      if (seen.has(commit)) continue
      seen.add(commit)
      git('-C', path, 'checkout', '--quiet', '--detach', commit)
      if (listingFailed(await runChecks(path, { checks: ['listings'], env }))) listed.push(commit)
    }
  } finally {
    removeCheckout()
  }
}

const tips = new Set(lines(readFileSync(0, 'utf8')).map((line) => line.split(' ')[1]))
for (const tip of tips) {
  if (DELETED.test(tip)) continue
  const commits = lines(git('rev-list', tip, '--not', published))
  if (commits.length > 0) await check(commits)
}

if (listed.length > 0) {
  console.error('\n[pre-push] nothing was pushed: these commits hold a listing of the exe, and would publish it.')
  for (const commit of listed) console.error(`  ${git('log', '-1', '--format=%h %s', '--abbrev=8', commit)}`)
  console.error('  A commit on top does not help, the history keeps it: redo them without the listing.')
} else if (!passed) {
  console.error('\n[pre-push] nothing was pushed: fix what is named above, commit it, and push again.')
}
process.exit(passed && listed.length === 0 ? 0 : 1)
