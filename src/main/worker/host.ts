// THE MAIN PROCESS'S SIDE OF THE WORKER — it starts the thread, asks it jobs
// and hears the answers (./thread.ts).
//
// The thread starts with the first job and stays for the next: starting one
// takes about 20 ms, and one that has run a job runs it faster again. A
// utility process, like the AI's (../brainHost.ts), takes about 105 to start
// and copies what it sends ([measured], docs/facts/code-layout.md).
//
// Every job asked ends, answered or failed. A thread that dies, or never
// comes up, fails what it had not answered, and the next job starts another.
//
// A busy main process can hear that a thread broke BEFORE the answers it
// had posted, and hears that it is over after all of them ([measured],
// docs/facts/code-layout.md). So the break is kept, and its jobs are settled
// at the thread's end.

import path from 'node:path'
import { Worker } from 'node:worker_threads'

import { relayFailure, reportFailure } from '../failures'
import type { JOBS } from './jobs'
import { ToldKind } from './thread'
import type { Asked, Job, Told } from './thread'

type InputOf<One> = One extends Job<infer Input, unknown> ? Input : never
type ValueOf<One> = One extends Job<never, infer Value> ? Value : never

/** Ask the worker for a job by its name. */
export type RunJob<Jobs> = <Name extends keyof Jobs & string>(
  name: Name,
  input: InputOf<Jobs[Name]>
) => Promise<ValueOf<Jobs[Name]>>

interface Waiting {
  resolve(value: unknown): void
  reject(error: Error): void
}

/** A host over the threads `start` makes. */
export function createWorkerHost<Jobs>(start: () => Worker): RunJob<Jobs> {
  interface Running {
    thread: Worker
    waiting: Map<Asked['id'], Waiting>
  }
  let running: Running | null = null
  let asked = 0

  const startThread = (): Running => {
    const started: Running = { thread: start(), waiting: new Map() }
    /** What the thread threw, once it has: it is ending by itself. */
    let broke: { error: Error } | null = null
    /** The next job starts another thread. */
    const retire = (): void => {
      if (running === started) running = null
    }
    /** What the thread still owes will not come. */
    const giveUp = (error: Error): void => {
      retire()
      for (const one of started.waiting.values()) one.reject(error)
      started.waiting.clear()
    }
    /** What the thread says is of no use, and it would go on: it is ended here. */
    const stop = (error: Error): void => {
      if (started.waiting.size === 0) reportFailure('running the worker', error)
      giveUp(error)
      void started.thread.terminate()
    }
    const settle = (id: Asked['id'], end: (one: Waiting) => void): void => {
      const one = started.waiting.get(id)
      if (one === undefined) return stop(new Error(`an answer to job ${id}, which nobody is waiting on`))
      started.waiting.delete(id)
      end(one)
    }
    started.thread.on('message', (told: Told) => {
      switch (told.kind) {
        case ToldKind.Answered:
          return settle(told.id, (one) => one.resolve(told.value))
        case ToldKind.Failed:
          return settle(told.id, (one) => one.reject(new Error(told.message)))
        case ToldKind.Reported:
          return relayFailure(told.report)
      }
    })
    started.thread.on('error', (error) => {
      broke = { error }
      retire()
    })
    started.thread.on('messageerror', stop)
    started.thread.on('exit', (code) => {
      if (broke !== null && started.waiting.size === 0) reportFailure('running the worker', broke.error)
      giveUp(broke === null ? new Error(`the worker stopped (${code}) before it answered`) : broke.error)
    })
    return started
  }

  return <Name extends keyof Jobs & string>(name: Name, input: InputOf<Jobs[Name]>) =>
    new Promise<ValueOf<Jobs[Name]>>((resolve, reject) => {
      const to = running ?? (running = startThread())
      const id = ++asked
      const question: Asked = { id, name, input }
      to.thread.postMessage(question)
      to.waiting.set(id, { resolve: (value) => resolve(value as ValueOf<Jobs[Name]>), reject })
    })
}

/** The app's own, over `worker.js`, which the build puts beside `index.js`
 * (electron.vite.config.ts). */
export const runJob = createWorkerHost<typeof JOBS>(() => new Worker(path.join(__dirname, 'worker.js')))
