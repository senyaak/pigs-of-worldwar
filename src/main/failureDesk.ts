// Where the main process's failure reports come in (./failures.ts).
//
// A report goes to the session log and to stderr, and crosses to the page,
// whose reporter puts it on the screen and into `console.error`
// (renderer/src/failures/report.ts). A spec fails at once on either, the
// stderr line by its `[failure]` marker (e2e/reports.ts).

import type { WebContents } from 'electron'

import { ReportKind, lineOf } from '../lib/failures'
import type { FailureReport } from '../lib/failures'
import { deliverFailuresTo, reportFailure } from './failures'
import { logTelemetry } from './telemetry'

/** The page that said it is listening, once one has. */
let page: WebContents | null = null
/** What was reported before it did. */
const waiting: FailureReport[] = []

const toPage = (report: FailureReport): void => {
  if (page !== null && !page.isDestroyed()) page.send('failure:report', report)
  else waiting.push(report)
}

const takeReport = (report: FailureReport): void => {
  const line = lineOf(report)
  logTelemetry(line)
  if (report.kind === ReportKind.Refusal) console.info(line)
  else console.error(line)
  toPage(report)
}

/** The page is up: it hears everything from here on, and what it missed. */
export function listenForFailures(contents: WebContents): void {
  page = contents
  for (const report of waiting.splice(0)) toPage(report)
}

/** Take every report from here on. A rejection nobody was waiting on is a
 * failure nobody would hear of, so it is one too. An uncaught throw needs
 * nothing here: Electron puts up its own dialog. */
export function watchFailures(): void {
  deliverFailuresTo(takeReport)
  process.on('unhandledRejection', (reason) => {
    reportFailure('a promise nobody was waiting on', reason)
  })
}
