import { defineConfig } from '@playwright/test'

// Fail-fast suite (docs/testing.md): short assertion timeout, serial order.
// The numbered folders group the e2e specs by milestone; no spec needs another
// to have run.
//
// TWO SUITES, and which folder a spec is in IS the split:
//
//   unit/  the engine, stepped directly. No window, no Electron, no game
//          installed — parsed data in, numbers out. This is what a build
//          server runs (.github/workflows/ci.yml).
//   e2e/   the app, driven against a REAL installation of the original. It
//          launches, it reads the player's own Maps/ and Chars/, and it can
//          only run on a machine that has the game.
//
// `npm run test:unit` and `npm run test:e2e` pick one; a bare `playwright test`
// runs both, unit first. `npm run boundaries` is what keeps the split honest —
// a unit spec may not import out of `e2e/`, and a spec that needs neither the
// app nor the game's files does not belong in `e2e/`.
//
// A RUN CLEANS UP AFTER ITSELF, at both ends. `e2e/scratch.ts` removes the
// save slots and the Electron profile a launched app writes — before, because
// a killed run or a hand-driven single spec leaves state with no teardown to
// collect it, and after, so the tree is left as it was found. It never touches
// `_tmp/` itself: that folder is the project's scratch space and most of what
// is in it was put there on purpose. `e2e/setup.ts` is the half before a run:
// it also writes the `.env` that tells a launched app where the game is, so any
// one spec runs alone.
//
// WHERE THE TIME WENT: `e2e/timing.ts` prints, after an e2e run, how long each
// spec spent in the fixture, in LOADING its starting state and in the test
// itself.
export default defineConfig({
  reporter: [[process.env.CI ? 'dot' : 'list'], ['./e2e/timing.ts']],
  globalSetup: './e2e/setup.ts',
  globalTeardown: './e2e/scratch.ts',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  workers: 1,
  fullyParallel: false,
  projects: [
    // `unit/weapons/` is a SUITE OF ITS OWN — one sub-suite per class, and one
    // for the skills no class carries. It is `unit/` in every way that matters
    // (no window, no Electron, no installed game, every test @nodata) and is a
    // separate project only so it can be run and read on its own:
    // `npm run test:weapons`. `test:unit` names both, so a build server still
    // runs the lot.
    { name: 'unit', testDir: './unit', testIgnore: '**/weapons/**' },
    { name: 'weapons', testDir: './unit/weapons' },
    { name: 'e2e', testDir: './e2e' }
  ]
})
