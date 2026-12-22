// The MAIN PROCESS's one reporter (.claude/rules/failures.md).
//
// A report goes where its thread said its reports go (`deliverFailuresTo`):
// the main thread's to the log, stderr and the page (./failureDesk.ts), a
// worker's to the main thread, which reports it as its own (./worker/). So a
// loader reports the same way whichever of the two it runs on. Nothing here
// imports Electron, which a worker thread does not have.

import { lineOf, reportOf } from '../lib/failures'
import type { FailureReport } from '../lib/failures'

/** A thread that said nothing, a spec's own process among them, has a console. */
let deliver = (report: FailureReport): void => console.error(lineOf(report))

/** Where this thread's reports go from here on. */
export function deliverFailuresTo(desk: (report: FailureReport) => void): void {
  deliver = desk
}

/** Say that doing `what` went wrong. */
export function reportFailure(what: string, error: unknown): void {
  deliver(reportOf(what, error))
}

/** Say what another thread reported. */
export function relayFailure(report: FailureReport): void {
  deliver(report)
}
