// Runs one thing under the machine's lock: waits in line for it, says while it
// waits who holds the lock and its place, starts the run, and gives the lock
// back when the run ends. The process ends with the run's own exit code.

import { joinLine } from './line.mjs'
import { lockIn } from './lock.mjs'

const POLL_MS = 5000
const SAY_AGAIN_MS = 60_000

/** What Windows answers for a file another process is reading or taking away at
 * that moment. The next look finds it settled. */
const BUSY = ['EPERM', 'EACCES', 'EBUSY']
/** Looks in a row that may meet one; more is a folder we may not write to. */
const BUSY_LOOKS = 12

function news(holder, { at, of }) {
  const who = holder?.checkout ?? 'nobody'
  const minutes = Math.round((Date.now() - (holder?.since ?? Date.now())) / 60000)
  return `[e2e-lock] waiting: ${who} has held the e2e lock for ${minutes} min; place ${at} of ${of} in the line`
}

/** Waits until this process is first in the line and has the lock. */
async function turn(lock, line, pollMs) {
  let said = { at: 0, of: 0, when: 0 }
  let busy = 0
  for (;;) {
    try {
      const place = line.place()
      if (place.at === 1 && lock.tryTake()) return
      if (place.at !== said.at || place.of !== said.of || Date.now() - said.when > SAY_AGAIN_MS) {
        console.log(news(lock.holder(), place))
        said = { ...place, when: Date.now() }
      }
      busy = 0
    } catch (error) {
      if (!BUSY.includes(error.code) || ++busy > BUSY_LOOKS) throw error
      console.log(`[e2e-lock] looking again: ${error.message}`)
    }
    await new Promise((done) => setTimeout(done, pollMs))
  }
}

/**
 * `folder` holds the lock and the line, `checkout` is the name the others read,
 * and `start` starts the run and returns its child process. A spec gives a
 * folder of its own, a stand-in for the run and a shorter `pollMs`.
 */
export async function underLock({ folder, checkout, start, pollMs = POLL_MS }) {
  const lock = lockIn(folder, checkout)
  const line = joinLine(folder, checkout)

  function release() {
    try {
      lock.release()
    } catch (error) {
      console.log(`[e2e-lock] the lock stays behind for the next in line to clear: ${error.message}`)
    }
  }

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      line.leave()
      release()
      process.exit(130)
    })
  }

  await turn(lock, line, pollMs)
  line.leave()
  console.log(`[e2e-lock] taken by ${checkout}`)

  const run = start()
  run.on('exit', (code) => {
    release()
    process.exit(code ?? 1)
  })
}
