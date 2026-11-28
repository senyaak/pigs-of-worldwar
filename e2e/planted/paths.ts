// Where the planted run (./planted.ts) and the spec that reads it
// (../harness.spec.ts) meet. A module of its own, because importing the
// planted file would register its tests in the outer run.

import path from 'node:path'

import { TMP } from '../launch'

/** Scratch for the planted run; the outer spec makes and wipes it. */
export const ROOT = path.join(TMP, 'e2e-harness')
/** The .env every planted launch reads: the real install, at the main menu. */
export const ENV_FILE = path.join(ROOT, '.env')
/** Its saves, away from the suite's own. */
export const SAVES = path.join(ROOT, 'saves')
/** The planted run's JSON report, which the outer spec reads. */
export const REPORT = path.join(ROOT, 'report.json')
/** Its console, for when the outer spec has to say why. */
export const OUTPUT = path.join(ROOT, 'output.log')

/**
 * How long a planted test may wait before Playwright calls it timed out. Each
 * one that plants a report then waits for ever, so ending as `failed` well
 * inside this — not `timedOut` at it — is the harness ending it.
 */
export const PLANTED_TIMEOUT = 30_000
