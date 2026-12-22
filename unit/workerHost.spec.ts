// THE MAIN PROCESS'S WORKER — a job asked by name is answered or fails, and
// never waits for ever. The rule is `.claude/rules/failures.md` and the issue's
// (#1523, R2: the load fails as it does today, and never hangs); the exe is no
// source here, it loads on its one thread.
//
// The host runs against real worker threads, written here as text because a
// thread does not go through Playwright's TypeScript. The thread's own side is
// served over a real channel, which clones and hands over as a thread's does.
// The two together, built, are what every battle GENERATE opens runs on
// (`e2e/000/generated-worker.spec.ts`).

import { expect, test } from '@playwright/test'
import { fstatSync } from 'node:fs'
import path from 'node:path'
import { MessageChannel, Worker } from 'node:worker_threads'

import { ReportKind } from '../src/lib/failures'
import type { FailureReport } from '../src/lib/failures'
import { deliverFailuresTo } from '../src/main/failures'
import { createWorkerHost } from '../src/main/worker/host'
import type { RunJob } from '../src/main/worker/host'
import { ToldKind, buffersUnder, serveJobs } from '../src/main/worker/thread'
import type { Asked, Job, Told } from '../src/main/worker/thread'

interface TestJobs {
  double: Job<number, number>
}

const threads: Worker[] = []
let reports: FailureReport[] = []

test.beforeEach(() => {
  reports = []
  deliverFailuresTo((report) => reports.push(report))
})
test.afterEach(async () => {
  await Promise.all(threads.splice(0).map((thread) => thread.terminate()))
})

const started = (thread: Worker): Worker => {
  threads.push(thread)
  return thread
}
/** A thread that runs `code`, `port` being its end of the pipe. */
const threadOf = (code: string, workerData?: Int32Array): Worker =>
  started(new Worker(`const port = require('node:worker_threads').parentPort\n${code}`, { eval: true, workerData }))
/** A host whose every thread runs `code`. */
const hostOf = (code: string): RunJob<TestJobs> => createWorkerHost<TestJobs>(() => threadOf(code))

const DOUBLES = `port.on('message', ({ id, input }) => port.postMessage({ kind: '${ToldKind.Answered}', id, value: input * 2 }))`

/** When `thread` is over. Asked for before anything is awaited: a process that
 * was busy hears the last answer and the end in one go, with no turn of a
 * promise between them. */
const over = (thread: Worker): Promise<number> => new Promise((resolve) => thread.once('exit', resolve))

const isOpen = (file: number): boolean => {
  try {
    fstatSync(file)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EBADF') return false
    throw error
  }
}

/** The jobs `inputs` asked of a thread that runs `code` and breaks, by a process
 * that hears nothing from the asking until that thread is over: every answer
 * and the break are waiting by then. The host's next thread doubles.
 *
 * Node hands over the break first, every time ([measured], #1560). The break
 * comes on the channel that said the thread is `online`; asked from there, the
 * process reads that channel to its end before it comes to the answers'.
 *
 * No event can say that the thread is over, for a busy process hears none. It
 * looks at a file the thread opened and left: Node closes it after the thread's
 * code has ended and its break is sent. */
const askedWhileBusy = (code: string, inputs: number[]): Promise<{ run: RunJob<TestJobs>; breaking: Worker; jobs: Promise<number>[] }> =>
  new Promise((resolve, reject) => {
    const file = new Int32Array(new SharedArrayBuffer(4))
    const breaking = threadOf(
      `Atomics.store(require('node:worker_threads').workerData, 0, require('node:fs').openSync(process.execPath))\n${code}`,
      file
    )
    const first = [breaking]
    const run = createWorkerHost<TestJobs>(() => first.pop() ?? threadOf(DOUBLES))
    breaking.once('online', () => {
      const jobs = inputs.map((input) => run('double', input))
      // The runner's own limit cannot end a loop that never lets go.
      const limit = performance.now() + 10_000
      while (Atomics.load(file, 0) === 0 || isOpen(Atomics.load(file, 0))) {
        if (performance.now() > limit) return reject(new Error('the thread did not end'))
      }
      resolve({ run, breaking, jobs })
    })
  })

test.describe('the host', () => {
  test('answers each job asked with its own answer, on one thread kept for the next', { tag: '@nodata' }, async () => {
    // The first is held until the second is asked, and answered after it.
    const run = hostOf(`let first
      port.on('message', (asked) => {
        if (asked.input === 7) return port.postMessage({ kind: '${ToldKind.Answered}', id: asked.id, value: 14 })
        if (first === undefined) return void (first = asked)
        for (const one of [asked, first]) port.postMessage({ kind: '${ToldKind.Answered}', id: one.id, value: one.input * 2 })
      })`)
    expect(threads).toHaveLength(0)
    expect(await Promise.all([run('double', 21), run('double', 5)])).toEqual([42, 10])
    expect(await run('double', 7)).toBe(14)
    expect(threads).toHaveLength(1)
  })

  test('a job told as failed is refused with its words, and the thread goes on', { tag: '@nodata' }, async () => {
    const run = hostOf(`port.on('message', ({ id, input }) => port.postMessage(
      input < 0 ? { kind: '${ToldKind.Failed}', id, message: 'less than nothing' } : { kind: '${ToldKind.Answered}', id, value: input * 2 }))`)
    await expect(run('double', -1)).rejects.toThrow('less than nothing')
    expect(await run('double', 1)).toBe(2)
    expect(threads).toHaveLength(1)
  })

  test('a thread that throws, that stops, or that never comes up fails every job asked of it; the next job starts another', { tag: '@nodata' }, async () => {
    for (const [code, words] of [
      [`port.on('message', () => { throw new Error('out of the job') })`, 'out of the job'],
      [`port.on('message', () => process.exit(3))`, 'the worker stopped (3) before it answered'],
      [`throw new Error('at the start')`, 'at the start']
    ]) {
      const run = hostOf(code)
      const both = await Promise.allSettled([run('double', 1), run('double', 2)])
      expect(both.map((one) => one.status === 'rejected' && String(one.reason))).toEqual([`Error: ${words}`, `Error: ${words}`])
    }
    expect(reports).toEqual([])

    let times = 0
    const run = createWorkerHost<TestJobs>(() =>
      started(
        ++times === 1
          ? new Worker(path.resolve('unit/no-such-worker.js'))
          : new Worker(`const port = require('node:worker_threads').parentPort\n${DOUBLES}`, { eval: true })
      )
    )
    await expect(run('double', 4)).rejects.toThrow('no-such-worker.js')
    expect(await run('double', 4)).toBe(8)
  })

  test('an input that cannot cross fails its own job alone', { tag: '@nodata' }, async () => {
    const run = hostOf(DOUBLES)
    const uncloneable = (() => 1) as unknown as number
    await expect(run('double', uncloneable)).rejects.toThrow('could not be cloned')
    expect(await run('double', 3)).toBe(6)
  })

  test('what the thread reports is reported here, and so is a break nobody was waiting through', { tag: '@nodata' }, async () => {
    const report: FailureReport = { kind: ReportKind.Refusal, text: 'decoding the texture: not a TIM' }
    const run = hostOf(`port.on('message', ({ id }) => {
      port.postMessage({ kind: '${ToldKind.Reported}', report: ${JSON.stringify(report)} })
      port.postMessage({ kind: '${ToldKind.Answered}', id, value: 0 })
      setImmediate(() => { throw new Error('after the answer') })
    })`)
    const answer = run('double', 1)
    const ended = over(threads[0])
    expect(await answer).toBe(0)
    // The first of them, and not the only one: the break can come with the answer.
    expect(reports[0]).toEqual(report)
    await ended
    expect(reports.slice(1)).toEqual([{ kind: ReportKind.Failure, text: 'running the worker: after the answer' }])
  })

  // #1560: R1 and R3.
  test('a job answered before its thread broke is answered, however busy this process was, and the break is reported once', { tag: '@nodata' }, async () => {
    const { breaking, jobs } = await askedWhileBusy(
      `port.on('message', ({ id, input }) => {
        port.postMessage({ kind: '${ToldKind.Answered}', id, value: input * 2 })
        throw new Error('after the answer')
      })`,
      [4]
    )
    const ended = over(breaking)
    expect(await Promise.all(jobs)).toEqual([8])
    await ended
    expect(reports).toEqual([{ kind: ReportKind.Failure, text: 'running the worker: after the answer' }])
  })

  const BREAKS_AT_NOUGHT = `port.on('message', ({ id, input }) => {
    if (input === 0) throw new Error('out of the job')
    port.postMessage({ kind: '${ToldKind.Answered}', id, value: input * 2 })
  })`

  // #1560: R2, where the test above of a thread that throws has no job answered.
  test('of the jobs a broken thread had, those it had not answered fail with its own error', { tag: '@nodata' }, async () => {
    const { breaking, jobs } = await askedWhileBusy(BREAKS_AT_NOUGHT, [4, 0, 5])
    const ended = over(breaking)
    expect(await Promise.allSettled(jobs)).toEqual([
      { status: 'fulfilled', value: 8 },
      { status: 'rejected', reason: new Error('out of the job') },
      { status: 'rejected', reason: new Error('out of the job') }
    ])
    await ended
    // Told to who asked, so not reported as well.
    expect(reports).toEqual([])
  })

  // #1560: R4. What the broken thread still has to say settles its own jobs.
  test('a job asked once the break is heard goes to a new thread, while the broken one still has an answer to give', { tag: '@nodata' }, async () => {
    const { run, breaking, jobs } = await askedWhileBusy(BREAKS_AT_NOUGHT, [4, 0])
    const next = new Promise<number>((resolve) => breaking.once('error', () => resolve(run('double', 5))))
    expect(await Promise.allSettled([...jobs, next])).toEqual([
      { status: 'fulfilled', value: 8 },
      { status: 'rejected', reason: new Error('out of the job') },
      { status: 'fulfilled', value: 10 }
    ])
    expect(threads).toHaveLength(2)
  })

  // #1560: UNCHANGED. Neither ends the thread by itself, as a throw does.
  test('a thread whose message cannot be read, or answers a job nobody asked, is ended at once', { tag: '@nodata' }, async () => {
    const strange = hostOf(`port.on('message', ({ id }) => port.postMessage({ kind: '${ToldKind.Answered}', id: id + 1, value: 0 }))`)
    const answered = strange('double', 1)
    const strangeOver = over(threads[0])
    await expect(answered).rejects.toThrow('an answer to job 2, which nobody is waiting on')
    await strangeOver

    // Said by hand: no message is known here that a thread can post and this side cannot read.
    const unread = hostOf(`port.on('message', () => {})`)
    const waiting = unread('double', 1)
    const unreadOver = over(threads[1])
    threads[1].emit('messageerror', new Error('could not be read'))
    await expect(waiting).rejects.toThrow('could not be read')
    await unreadOver
    expect(reports).toEqual([])
  })
})

test.describe('the thread', () => {
  /** What `jobs` tells of one job asked. */
  const told = async (jobs: object, name: string, input: unknown): Promise<Told> => {
    const { port1, port2 } = new MessageChannel()
    serveJobs(port1, jobs)
    try {
      return await new Promise<Told>((resolve) => {
        port2.once('message', resolve)
        port2.postMessage({ id: 9, name, input } satisfies Asked)
      })
    } finally {
      port2.close()
    }
  }

  test('hands its buffers over, and keeps nothing of them', { tag: '@nodata' }, async () => {
    const picture = new Uint8Array([1, 2, 3])
    const answer = await told(
      { draw: async (input: number) => ({ value: { input, picture, again: picture }, transfer: buffersUnder([picture, picture]) }) },
      'draw',
      5
    )
    expect(answer).toEqual({
      kind: ToldKind.Answered,
      id: 9,
      value: { input: 5, picture: new Uint8Array([1, 2, 3]), again: new Uint8Array([1, 2, 3]) }
    })
    // Handed over rather than copied: a transferred buffer is left empty.
    expect(picture.byteLength).toBe(0)
  })

  test('an array on a part of its buffer is not handed over', { tag: '@nodata' }, async () => {
    // Two arrays on one buffer: giving the first would empty the second.
    const both = new Uint8Array(8)
    expect(() => buffersUnder([both.subarray(0, 4)])).toThrow('an array of 4 bytes on a buffer of 8 cannot be handed over')
    // A small Buffer of Node's, which lies on its pool.
    expect(() => buffersUnder([Buffer.from('pooled')])).toThrow('cannot be handed over')
    expect(await told({ part: async () => ({ value: 0, transfer: buffersUnder([both.subarray(4)]) }) }, 'part', null)).toMatchObject({
      kind: ToldKind.Failed,
      message: expect.stringContaining('copy it first')
    })
    expect(buffersUnder([both])).toEqual([both.buffer])
  })

  test('a job that throws, one nobody has, and an answer that cannot cross are each told as failed', { tag: '@nodata' }, async () => {
    const jobs = {
      fails: async () => {
        throw new Error('no GENMUD.GEN')
      },
      uncloneable: async () => ({ value: () => 1, transfer: [] })
    }
    expect(await told(jobs, 'fails', null)).toEqual({ kind: ToldKind.Failed, id: 9, message: 'no GENMUD.GEN' })
    expect(await told(jobs, 'toString', null)).toEqual({ kind: ToldKind.Failed, id: 9, message: 'no job called toString' })
    expect(await told(jobs, 'uncloneable', null)).toMatchObject({ kind: ToldKind.Failed, id: 9, message: expect.stringContaining('could not be cloned') })
  })
})
