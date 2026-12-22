// The line of those who wait for the lock (scripts/lock.mjs), first come first
// served: a directory in `folder` with one ticket file for each waiter.
//
// A ticket's name is the order: the time its process began to wait, then its
// process id and a random part, so two that began in one millisecond still
// stand in one order that everybody reads alike.
//
// A waiter renews its ticket's time at every look. A ticket is a gone waiter's
// when its process is gone, which shows at once, or when it has not been renewed
// for GONE_MS: Windows gives process ids out again, and a killed waiter whose id
// another process got would otherwise hold the line up for good. A live waiter
// that is taken for gone all the same, because the whole machine slept, writes
// its ticket again under the same name and has its place back.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { alive } from './lock.mjs'

/** 24 looks at the usual five seconds: a waiter does nothing but sleep and look,
 * so no shortage of processor time keeps it from all of them. */
const GONE_MS = 120_000

const TICKET = /^\d{15}-(\d+)-[\w-]+\.json$/

/** A place in the line in `folder`, for a run of `checkout`. */
export function joinLine(folder, checkout) {
  const directory = join(folder, '.pow-e2e.line')
  const since = Date.now()
  const ticket = `${String(since).padStart(15, '0')}-${process.pid}-${randomUUID()}.json`

  function write() {
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, ticket), JSON.stringify({ pid: process.pid, checkout, since }))
  }

  function renew() {
    const now = new Date()
    try {
      utimesSync(join(directory, ticket), now, now)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      write()
    }
  }

  /** Whether the waiter behind the ticket `name` is gone; its ticket goes too. */
  function gone(name) {
    const path = join(directory, name)
    const stat = statSync(path, { throwIfNoEntry: false })
    if (!stat) return true
    if (alive(Number(TICKET.exec(name)[1])) && Date.now() - stat.mtimeMs <= GONE_MS) return false
    rmSync(path, { force: true })
    return true
  }

  /** Where this waiter stands now, counted from 1, and how many wait. */
  function place() {
    renew()
    const waiting = readdirSync(directory)
      .filter((name) => TICKET.test(name) && (name === ticket || !gone(name)))
      .sort()
    return { at: waiting.indexOf(ticket) + 1, of: waiting.length }
  }

  function leave() {
    try {
      rmSync(join(directory, ticket), { force: true, maxRetries: 3 })
    } catch {
      // not a failure: the ticket is no longer renewed, so the others clear it.
    }
  }

  write()
  return { place, leave }
}
