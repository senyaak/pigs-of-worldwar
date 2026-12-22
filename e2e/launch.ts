// Shared Electron launch helper for the e2e suite (docs/testing.md).
//
// Every launch goes through here so the error listeners are attached before
// the renderer bundle runs: a renderer that died at top level keeps its static
// markup, and only the collected errors tell a passing test from wreckage.

import { _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { formatLaunch } from '../src/lib/game/launchSettings'
import type { LaunchSettings } from '../src/lib/game/launchSettings'
import { tap } from './controller'
import { Reports } from './reports'

/** Repo root — the folder holding package.json. */
export const REPO_ROOT = path.dirname(__dirname)

/**
 * The real game installation the suite reads from (never writes to).
 * This repo lives inside the game folder, so the parent is the default;
 * POW_GAME_DIR overrides it on machines laid out differently.
 */
export const GAME_DIR = process.env.POW_GAME_DIR || path.dirname(REPO_ROOT)

/** Scratch space for env files and fabricated installs; wiped by the specs. */
export const TMP = path.join(REPO_ROOT, '_tmp')

/**
 * The .env that names the game's folder, for every launch that starts located.
 * `e2e/setup.ts` writes it before a run. Standalone specs bring their own.
 */
export const PHASE_ENV = path.join(TMP, 'phase', '.env')

/**
 * Where a launched app keeps its saves. The app's own default is `saves/` at
 * the root of the checkout, which is a real player's real campaign — a spec
 * that saves an army writes over a slot without asking, so the suite points
 * `POW_SAVE_DIR` here instead (src/main/saves.ts).
 */
export const SAVE_DIR = path.join(TMP, 'saves')

/**
 * ...and where it keeps its PROFILE, for the same reason. Electron's default
 * user-data directory is keyed by the app's name, so a launched test app and
 * the app a developer is playing share one — and with it one `localStorage`,
 * which is where the console's layout nudges are stashed between runs
 * (`main.ts`). An evening of moving furniture would be quietly overwritten by
 * the next `npx playwright test`, whose own layout is written back when its
 * window closes. So a run gets a profile of its own.
 */
export const PROFILE_DIR = path.join(TMP, 'profile')

/**
 * ...and what the start-up launcher was last told (src/main/launchFile.ts).
 * Nothing writes this one: no file is a first start, which is what every spec
 * that does not say otherwise runs at — 640x480, High Detail.
 */
const LAUNCH_FILE = path.join(TMP, 'launch.bin')

export interface Launched {
  app: ElectronApplication
  page: Page
  /** Uncaught renderer errors and console.error output, in order (./reports.ts). */
  errors: Reports['errors']
  /** Main-process stdout/stderr, line by line. */
  log: Reports['log']
}

export interface LaunchOptions {
  /** Value for POW_ENV_FILE — where the app reads/writes its .env. */
  envFile: string
  /** Value for POW_SAVE_DIR; `SAVE_DIR` unless a spec wants one of its own. */
  saveDir?: string
  /** Extra CLI arguments, e.g. --game-dir=… */
  args?: string[]
  /**
   * The suite runs windowed by default so tests do not take over the
   * screen; the one spec that checks the real fullscreen launch sets false.
   */
  windowed?: boolean
  /**
   * The reports this spec provokes on purpose, each as narrowly as the text
   * it expects. Any other report — a renderer `console.error` or uncaught
   * error, or a main-process failure — ends the running test at once, with
   * the report as the reason.
   */
  expected?: RegExp[]
  /**
   * Whether the launch plays the cold start — InfoLogo, Sheff, `bruno1` and
   * FMV 01, two minutes and more before the menu (`ui/coldStart.ts`) — and
   * the title screen after it, which waits for a key (`ui/titleScreen.ts`).
   * Off unless asked, as the sound is: a spec reaches the menu at once, and
   * a fabricated install, which has no films, says nothing about them. The
   * specs whose subject is the chain or the title turn it on.
   */
  coldStart?: boolean
  /**
   * Whether the launch stops at the START-UP LAUNCHER, which every start of the
   * game opens with (src/main/launcher.ts). Off unless asked: a spec reaches
   * the game at once, on what the launcher's file says. With it on, `page` is
   * the launcher's own, and the game's window is a later one of `app`'s.
   */
  launcher?: boolean
  /** Value for POW_LAUNCH_FILE; a file that is not there unless a spec wants
   * the game started on settings of its own (`writeLaunch`). */
  launchFile?: string
  /** Environment variables of the spec's own, over the suite's: the network
   * spec's loopback port and addresses (src/main/net/ipcNet.ts). */
  env?: Record<string, string>
}

/** Leave `settings` in `file` as the launcher would have, for a launch to find. */
export function writeLaunch(file: string, settings: LaunchSettings): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, formatLaunch(settings), 'utf8')
}

/**
 * Launch the built app (`out/main/index.js`, the way `npm start` runs it).
 * `envFile` is required on purpose: a spec that forgets it would read and
 * clobber the developer's real .env.
 */
/**
 * From the main menu into the asset browsers (the debug file list). The
 * original has no such screen, so it is not a menu bar — it is the remake's
 * own F1, and the suite reaches it the same way the key does.
 */
export async function openAssets(page: Page): Promise<void> {
  await tap(page, 'assets')
}

export async function launchApp(options: LaunchOptions): Promise<Launched> {
  const app = await electron.launch({
    args: [
      '.',
      // Never the developer's own profile — see PROFILE_DIR above.
      `--user-data-dir=${PROFILE_DIR}`,
      ...(options.windowed === false ? [] : ['--windowed']),
      ...(options.args ?? [])
    ],
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      POW_ENV_FILE: options.envFile,
      // Never the developer's own campaign — see SAVE_DIR above.
      POW_SAVE_DIR: options.saveDir ?? SAVE_DIR,
      // Show the window without pulling the foreground off the developer —
      // a run launches the app several times (src/main/index.ts).
      POW_NO_FOCUS: '1',
      // …and do it QUIETLY. A phase is minutes of gunfire and squealing that
      // nobody is listening to. Set POW_MUTE=0 to hear a run.
      POW_MUTE: process.env['POW_MUTE'] ?? '1',
      // …and straight to the menu, past the cold start (`coldStart` above).
      POW_COLD_START: options.coldStart === true ? '1' : '0',
      // …and past the launcher before it (`launcher` above).
      POW_LAUNCHER: options.launcher === true ? '1' : '0',
      POW_LAUNCH_FILE: options.launchFile ?? LAUNCH_FILE,
      ...options.env
    } as Record<string, string>
  })
  const reports = new Reports(options.expected ?? [])
  reports.watchMain(app)
  const page = await app.firstWindow()
  reports.watchRenderer(page)
  // The game's window, where the launcher's came first.
  app.on('window', (later) => {
    if (later !== page) reports.watchRenderer(later)
  })
  await page.waitForLoadState('domcontentloaded')
  return { app, page, errors: reports.errors, log: reports.log }
}
