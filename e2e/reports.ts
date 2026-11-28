// The app's own reports, watched for every launch (.claude/rules/testing.md,
// "A failure fails the test at once"; docs/testing.md, "Fail fast").
//
// A report is a renderer `console.error` or uncaught error, or a line the main
// process's reporter writes to stderr. The first one the spec did not name at
// launch ends the running test, with the report as the reason — instead of the
// test waiting out a timeout and naming the wrong thing.

import type { ElectronApplication, Page } from '@playwright/test'

/** Who said it. */
export enum Reporter {
  Renderer = 'the renderer',
  Main = 'the main process'
}

/**
 * The main process's failure marker: its reporter writes every failure to
 * stderr as `[failure] <what>: <why>` (src/main/failures.ts). Nothing else on
 * stderr is the app's own word — Chromium's lines start `[<pid>:…`.
 */
const MAIN_FAILURE = /^\[failure\] /

/** A report nobody named, and the reason the running test ended. */
export class UnexpectedReport extends Error {
  constructor(reporter: Reporter, report: string) {
    super(`${reporter} reported what no spec expects: ${report}`)
    this.name = 'UnexpectedReport'
  }
}

/**
 * End the running test with the report as its reason, now. Thrown from outside
 * the test's own flow, it reaches Playwright's worker as an uncaught error,
 * which fails the current test with it and interrupts whatever the test was
 * waiting on — the way an `expect` inside an event handler does. The worker is
 * then replaced, so the next spec gets an app of its own.
 */
function endTheTest(reporter: Reporter, report: string): void {
  setImmediate(() => {
    throw new UnexpectedReport(reporter, report)
  })
}

/** Split a stream's chunks into whole lines, however the chunks fall. */
function lines(each: (line: string) => void): (chunk: Buffer | string) => void {
  let partial = ''
  return (chunk) => {
    const parts = (partial + String(chunk)).split(/\r?\n/)
    partial = parts.pop() ?? ''
    for (const line of parts) if (line.trim()) each(line)
  }
}

export class Reports {
  /**
   * Uncaught renderer errors and console.error output, in order — the expected
   * ones too, so a spec can wait for the report it provoked.
   */
  readonly errors: string[] = []
  /** Main-process stdout/stderr, line by line. */
  readonly log: string[] = []

  /** `expected`: the reports the spec provokes on purpose, each as narrowly as
   * the text it expects. */
  constructor(private readonly expected: RegExp[]) {}

  /** One report has ended the test; what follows it would only end the next. */
  private ended = false

  private heard(reporter: Reporter, report: string): void {
    if (this.ended || this.expected.some((pattern) => pattern.test(report))) return
    this.ended = true
    endTheTest(reporter, report)
  }

  /** Before the first window, so nothing the main process says at start is missed. */
  watchMain(app: ElectronApplication): void {
    app.process().stdout?.on('data', lines((line) => this.log.push(line)))
    app.process().stderr?.on(
      'data',
      lines((line) => {
        this.log.push(line)
        if (MAIN_FAILURE.test(line)) this.heard(Reporter.Main, line)
      })
    )
  }

  watchRenderer(page: Page): void {
    const said = (report: string): void => {
      this.errors.push(report)
      this.heard(Reporter.Renderer, report)
    }
    page.on('pageerror', (error) => said(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') said(message.text())
    })
  }
}
