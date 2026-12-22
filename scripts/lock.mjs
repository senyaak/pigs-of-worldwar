// The one lock of the machine: a directory in `folder`, and in it `owner.json`,
// who holds it.
//
// Taking it is two steps, and each lets one process through: `mkdir` makes the
// directory, and the signature is written only where there is none. Clearing a
// lock whose holder is gone moves that holder's signature aside, reads what it
// moved, and signs in its place. The directory never goes away meanwhile, so
// nobody can take it in between; and a signature that turns out to be another
// one, because the lock changed hands since the look, is put back.
//
// The directory's name and `owner.json` are what the script before #1542 reads
// and writes too: a branch that still has it waits for the same lock.

import { randomUUID } from 'node:crypto'
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const STALE_MINUTES = 45
/** A lock with no signature is one being taken or given back, which is over at
 * once. After this long its process died in the middle of that. */
const UNSIGNED_MINUTES = 1

const minutesSince = (time) => (Date.now() - time) / 60000

/** Whether a process of this user has the id. */
export function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    // not a failure: the refusal is the answer. An id that belongs to somebody
    // else's process now is no longer the one that was written down.
    return false
  }
}

/** The lock in `folder`, for a run of `checkout`. */
export function lockIn(folder, checkout) {
  const directory = join(folder, '.pow-e2e.lock')
  const owner = join(directory, 'owner.json')
  let mine = null

  /** Who holds the lock: null when nobody does, or nobody has signed it. */
  function holder() {
    try {
      return JSON.parse(readFileSync(owner, 'utf8'))
    } catch (error) {
      // not a failure: there is no signature, or the script from before #1542
      // is writing it now.
      if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
      throw error
    }
  }

  /** Puts our signature on the lock; false when it has one. It is written whole
   * and then given its name, so a process that dies here leaves none, never a
   * half that nobody can read or clear. */
  function sign() {
    const signature = { pid: process.pid, checkout, since: Date.now() }
    const draft = join(directory, `draft-${randomUUID()}.json`)
    try {
      writeFileSync(draft, JSON.stringify(signature))
      linkSync(draft, owner)
    } catch (error) {
      // not a failure: another process signed first, or gave the lock back.
      if (error.code === 'EEXIST' || error.code === 'ENOENT') return false
      throw error
    }
    mine = signature
    return true
  }

  /** Takes the signature `held` off the lock; false when it is not there now. */
  function withdraw(held) {
    const aside = join(directory, `was-${randomUUID()}.json`)
    try {
      renameSync(owner, aside)
    } catch (error) {
      // not a failure: another process took it off first.
      if (error.code === 'ENOENT') return false
      throw error
    }
    const found = JSON.parse(readFileSync(aside, 'utf8'))
    if (found.pid === held.pid && found.since === held.since) return true
    renameSync(aside, owner)
    return false
  }

  /** One try at the lock; whether it is ours now. */
  function tryTake() {
    try {
      mkdirSync(directory)
      return sign()
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
    const held = holder()
    if (held === null) {
      const made = statSync(directory, { throwIfNoEntry: false })
      if (!made || minutesSince(made.mtimeMs) < UNSIGNED_MINUTES || !sign()) return false
      console.log('[e2e-lock] cleared a stale lock that nobody signed')
      return true
    }
    if (alive(held.pid) && minutesSince(held.since) <= STALE_MINUTES) return false
    if (!withdraw(held)) return false
    console.log(`[e2e-lock] clearing a stale lock from ${held.checkout} (pid ${held.pid})`)
    return sign()
  }

  /** Gives the lock back, if it is still ours. */
  function release() {
    if (mine === null || !withdraw(mine)) return
    mine = null
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
  }

  return { holder, withdraw, tryTake, release }
}
