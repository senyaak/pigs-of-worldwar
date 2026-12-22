// The worker thread's entry, built as `worker.js` (electron.vite.config.ts).

import { parentPort } from 'node:worker_threads'

import { deliverFailuresTo } from '../failures'
import { JOBS } from './jobs'
import { ToldKind, serveJobs } from './thread'
import type { Told } from './thread'

const port = parentPort
if (port === null) throw new Error('worker.js runs as a worker thread of the main process')

deliverFailuresTo((report) => port.postMessage({ kind: ToldKind.Reported, report } satisfies Told))
serveJobs(port, JOBS)
