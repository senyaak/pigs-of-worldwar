// The planted run's own config (../harness.spec.ts runs it). No globalSetup:
// `e2e/scratch.ts` would clear the profile and saves of the run that started
// this one.

import { defineConfig } from '@playwright/test'

import path from 'node:path'

import { PLANTED_TIMEOUT, REPORT, ROOT } from './paths'

export default defineConfig({
  testDir: '.',
  testMatch: 'planted.ts',
  // Inside the scratch the outer spec wipes, not beside the sources.
  outputDir: path.join(ROOT, 'results'),
  reporter: [['json', { outputFile: REPORT }]],
  timeout: PLANTED_TIMEOUT,
  expect: { timeout: 5_000 },
  workers: 1,
  retries: 0
})
