// THE WORKER'S SIDE — jobs answered on a thread of their own, and what crosses
// between it and the main process (./host.ts).
//
// Work longer than a frame (about 16 ms) is not the main process's: it answers
// every window and every loader. It is a job here instead: a name, plain data
// in, plain data out. A job runs where there is no Electron, so what it needs
// of it (a validated path) comes in with its input.

import type { MessagePort } from 'node:worker_threads'

import { describeError } from '../../lib/failures'
import type { FailureReport } from '../../lib/failures'

/** What a job answers with. */
export interface JobAnswer<Value> {
  value: Value
  /** The buffers under `value` that are handed over rather than copied: the
   * worker has nothing left of them (`buffersUnder`). */
  transfer: ArrayBuffer[]
}

export type Job<Input, Value> = (input: Input) => Promise<JobAnswer<Value>>

/** One job asked. `id` is the host's, and comes back with the answer. */
export interface Asked {
  id: number
  name: string
  input: unknown
}

export enum ToldKind {
  Answered = 'answered',
  Failed = 'failed',
  /** A report of the worker's own reporter, on its way to the main one's. */
  Reported = 'reported'
}

export type Told =
  | { kind: ToldKind.Answered; id: Asked['id']; value: unknown }
  | { kind: ToldKind.Failed; id: Asked['id']; message: string }
  | { kind: ToldKind.Reported; report: FailureReport }

/** The buffers `arrays` lie on, each once, as a transfer list takes them. A
 * buffer goes whole, so an array on a part of one is refused: it would take
 * along what lies beside it, and a small `Buffer` of Node's lies on a pool that
 * cannot go at all. Nothing in the worker may read an array it has given. */
export function buffersUnder(arrays: Iterable<ArrayBufferView>): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>()
  for (const { buffer, byteLength } of arrays) {
    if (!(buffer instanceof ArrayBuffer) || byteLength !== buffer.byteLength) {
      throw new Error(`an array of ${byteLength} bytes on a buffer of ${buffer.byteLength} cannot be handed over: copy it first`)
    }
    buffers.add(buffer)
  }
  return [...buffers]
}

/** Answer every job asked over `port` out of `jobs`. One that throws, or whose
 * answer cannot cross, is told as failed: nobody is left waiting on it. */
export function serveJobs<Jobs extends object>(port: MessagePort, jobs: Jobs): void {
  const send = (told: Told, transfer: ArrayBuffer[] = []): void => port.postMessage(told, transfer)

  const answer = async ({ id, name, input }: Asked): Promise<void> => {
    try {
      if (!Object.hasOwn(jobs, name)) throw new Error(`no job called ${name}`)
      const job = jobs[name as keyof Jobs] as Job<unknown, unknown>
      const { value, transfer } = await job(input)
      send({ kind: ToldKind.Answered, id, value }, transfer)
    } catch (error) {
      send({ kind: ToldKind.Failed, id, message: describeError(error) })
    }
  }
  port.on('message', (asked: Asked) => void answer(asked))
}
