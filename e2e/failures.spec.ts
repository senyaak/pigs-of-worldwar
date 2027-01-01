// Standalone spec (no phase): a failure reaches the person
// (.claude/rules/failures.md, "Reports it"; the two reporters are named in
// docs/fleet/project.md § Build rules).
//
// It runs against a fabricated install, because a real install fails at none of
// the catches this drives: every failure below is a real one, of a real catch or
// a real { ok: false } answer, and each test provokes it on purpose and says so by
// the text it expects. What needs the campaign screens or a battle walks them on
// the real install.

import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { ActionName, ActionOutcome } from '../src/renderer/src/actions/actions'
import type { ActionEnd } from '../src/renderer/src/actions/actions'
import { tap } from './controller'
import { GAME_DIR, TMP, launchApp, openAssets } from './launch'
import { openBattle } from './load'
import { choose, labels, openSaveArmy, passSides, raiseCampaign, setSlots } from './menu'
import { holdShaders, letShadersGo, shadersAwaited } from './shaderHold'

const ROOT = path.join(TMP, 'e2e-failures')
const ENV_FILE = path.join(ROOT, '.env')
const FAKE_GAME = path.join(ROOT, 'game')
const SAVES = path.join(ROOT, 'saves')
const LOG_DIR = TMP

/** What the fabricated install costs the main menu, which every launch opens. */
const NO_MENU_ART = /^\[failure\] loading the menu art: /
const NO_SOUND_BANK = /^\[failure\] loading the sound bank: /
const NO_MUSIC = /^\[failure\] loading the music track 2: /
/** Every launch on the fabricated install expects those three, and names what
 * else it provokes; any other report ends the test (e2e/reports.ts). */
const FAKE = [NO_MENU_ART, NO_SOUND_BANK, NO_MUSIC]

const line = (page: Page, text: string | RegExp) =>
  page.locator('#failures .failure-line').filter({ hasText: text })

/** Every session log written since `started`. A log is named by the second its
 * session began, so a name does not say which launch wrote it; the time it was
 * written does. */
const sessionLogs = (started: number): string =>
  readdirSync(LOG_DIR)
    .filter((name) => name.startsWith('telemetry-') && statSync(path.join(LOG_DIR, name)).mtimeMs >= started)
    .map((name) => readFileSync(path.join(LOG_DIR, name), 'utf8'))
    .join('\n')

test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(path.join(FAKE_GAME, 'Maps'), { recursive: true })
  writeFileSync(path.join(FAKE_GAME, 'warhogs_.exe'), 'stub')
  writeFileSync(ENV_FILE, `GAME_DIR=${FAKE_GAME}\n`)
})

test.afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
})

test('a renderer failure is on the screen, in the console and goes away on a click', async () => {
  const launched = await launchApp({ envFile: ENV_FILE, expected: FAKE })
  try {
    // ui/barScreen.ts: the main menu has no art on this install.
    const report = line(launched.page, 'loading the menu art')
    await expect(report).toBeVisible()
    await expect.poll(() => launched.errors.filter((e) => NO_MENU_ART.test(e)).length).toBeGreaterThan(0)
    // audio/bank.ts: an { ok: false } answer, and the menu goes on silent.
    await expect(line(launched.page, 'loading the sound bank: FESounds/Fesounds.srl')).toBeVisible()

    // The mouse works every overlay (.claude/rules/code.md), and the app goes on
    // underneath: the file list is still reachable.
    await report.click()
    await expect(report).toBeHidden()
    await openAssets(launched.page)
    await expect(launched.page.locator('#file-list')).toContainText('warhogs_.exe')
  } finally {
    await launched.app.close()
  }
})

test('the same failure twice is one line on the strip', async () => {
  const launched = await launchApp({ envFile: ENV_FILE, expected: [...FAKE, /^the same one$/] })
  try {
    await expect(line(launched.page, 'loading the menu art')).toBeVisible()
    await launched.page.evaluate(() => {
      setTimeout(() => {
        throw new Error('the same one')
      })
      setTimeout(() => {
        throw new Error('the same one')
      })
    })
    await expect.poll(() => launched.errors.filter((e) => e.includes('the same one')).length).toBe(2)
    await expect(line(launched.page, 'the same one')).toHaveCount(1)
  } finally {
    await launched.app.close()
  }
})

test('a main-process failure reaches the screen, the console, stderr and the log', async () => {
  // main/saves.ts: a "save" that is a folder is one the list reports and skips.
  rmSync(SAVES, { recursive: true, force: true })
  mkdirSync(path.join(SAVES, 'BROKEN.json'), { recursive: true })
  writeFileSync(path.join(SAVES, 'GOOD.json'), '{}')
  const started = Math.floor(Date.now() / 1000) * 1000
  const expected = /^\[failure\] reading the save BROKEN: /
  const launched = await launchApp({ envFile: ENV_FILE, saveDir: SAVES, expected: [...FAKE, expected] })
  try {
    const listed = await launched.page.evaluate(() => window.api.listSaves())
    expect(listed.ok && listed.saves.map((save) => save.name)).toEqual(['GOOD'])
    await expect(line(launched.page, 'reading the save BROKEN')).toBeVisible()
    await expect.poll(() => launched.errors.filter((e) => expected.test(e)).length).toBe(1)
    await expect.poll(() => launched.log.filter((l) => expected.test(l)).length).toBe(1)

    expect(sessionLogs(started)).toContain('[failure] reading the save BROKEN: ')
  } finally {
    await launched.app.close()
  }
})

test('what no catch took is on the screen too', async () => {
  const launched = await launchApp({
    envFile: ENV_FILE,
    expected: [
      ...FAKE,
      /^nobody waits on this$/,
      /^nobody catches this$/,
      /^\[failure\] a promise nobody was waiting on: nothing waits in main$/
    ]
  })
  try {
    await expect(line(launched.page, 'loading the menu art')).toBeVisible()
    await launched.page.evaluate(() => {
      void Promise.reject(new Error('nobody waits on this'))
      setTimeout(() => {
        throw new Error('nobody catches this')
      })
    })
    await expect(line(launched.page, 'uncaught: nobody waits on this')).toBeVisible()
    await expect(line(launched.page, 'uncaught: nobody catches this')).toBeVisible()
    // The harness has them as well, from the page's own errors.
    await expect.poll(() => launched.errors.filter((e) => e.includes('nobody')).length).toBe(2)

    // ...and a rejection nobody waits on in the main process (main/failures.ts).
    await launched.app.evaluate(() => {
      void Promise.reject(new Error('nothing waits in main'))
    })
    await expect(line(launched.page, 'a promise nobody was waiting on: nothing waits in main')).toBeVisible()
  } finally {
    await launched.app.close()
  }
})

test('only "the file is not there" is the empty answer about saves', async () => {
  // failures.md: test for exactly ENOENT; anything else goes on.
  const missing = path.join(ROOT, 'no-such-folder')
  const launched = await launchApp({ envFile: ENV_FILE, saveDir: missing, expected: FAKE })
  try {
    const answers = await launched.page.evaluate(async () => ({
      list: await window.api.listSaves(),
      read: await window.api.readSave('NOBODY'),
      remove: await window.api.deleteSave('NOBODY')
    }))
    expect(answers).toEqual({
      list: { ok: true, saves: [] },
      read: { ok: true, text: null },
      remove: { ok: true }
    })
    // A name that is no name is not "not there".
    const named = await launched.page.evaluate(() => window.api.readSave('../escape'))
    expect(named.ok).toBe(false)
  } finally {
    await launched.app.close()
  }

  // A "folder" that is a file cannot be listed.
  const file = path.join(ROOT, 'a-file')
  writeFileSync(file, 'not a folder')
  const blocked = await launchApp({ envFile: ENV_FILE, saveDir: file, expected: FAKE })
  try {
    const list = await blocked.page.evaluate(() => window.api.listSaves())
    expect(list.ok).toBe(false)
  } finally {
    await blocked.app.close()
  }

  // A "save" that is a folder can be neither read nor deleted.
  const folders = path.join(ROOT, 'saves-folder')
  mkdirSync(path.join(folders, 'BROKEN.json'), { recursive: true })
  const stuck = await launchApp({ envFile: ENV_FILE, saveDir: folders, expected: FAKE })
  try {
    const answers = await stuck.page.evaluate(async () => ({
      read: await window.api.readSave('BROKEN'),
      remove: await window.api.deleteSave('BROKEN')
    }))
    expect(answers.read.ok).toBe(false)
    expect(answers.remove.ok).toBe(false)
  } finally {
    await stuck.app.close()
  }
})

test('a saves folder that cannot be listed or written reaches the strip, and the game goes on', async () => {
  // src/renderer/src/campaign.ts, `listCampaigns` and `saveTo`; failures.md,
  // "Reports it". What is being lost here is the player's progress.
  test.setTimeout(60_000)
  const realEnv = path.join(ROOT, 'real.env')
  writeFileSync(realEnv, `GAME_DIR=${GAME_DIR}\n`)
  // A "folder" that is a file can be neither listed nor written into.
  const saves = path.join(ROOT, 'saves-no-folder')
  writeFileSync(saves, 'not a folder')
  const listing = /^\[failure\] listing the saves: /
  const saving = /^\[failure\] saving the army, so it is not kept: /
  const launched = await launchApp({ envFile: realEnv, saveDir: saves, expected: [listing, saving] })
  try {
    const { page } = launched
    await raiseCampaign(page, 'LOST')
    // A campaign begun asks nothing of the folder.
    await expect(page.locator('#failures .failure-line')).toHaveCount(0)

    await openSaveArmy(page)
    await expect(line(page, 'listing the saves')).toBeVisible()
    expect(await labels(page, 'saveScreen')).toEqual(Array(8).fill('---'))

    // The player is told, and the squad comes back all the same. exe: the
    // writer's result is never looked at (0x450490, 0x42C41B..0x42C420).
    await tap(page, 'menuSelect')
    await expect(page.locator('#player')).toBeVisible()
    await expect(line(page, 'saving the army, so it is not kept')).toBeVisible()
    await expect.poll(() => launched.errors.filter((e) => saving.test(e)).length).toBe(1)
    expect(readFileSync(saves, 'utf8')).toBe('not a folder')
  } finally {
    await launched.app.close()
  }
})

test('a game folder that will not do is a Refusal by name, and goes once it is answered', async () => {
  // failures.md, "A refusal is not a failure": shown like one, logged as a
  // refusal, not an error, and a test expects it by name.
  const started = Math.floor(Date.now() / 1000) * 1000
  // The fabricated install, once it is taken, costs the menu what it always does.
  const launched = await launchApp({ envFile: path.join(ROOT, 'nothing-saved.env'), expected: FAKE })
  try {
    const { page } = launched
    const said: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'info') said.push(message.text())
    })
    await expect(page.locator('#select-dir')).toBeVisible()

    const refused = page.locator('#failures .failure-line.refusal')
    const nowhere = path.join(ROOT, 'nowhere')
    await page.locator('#path-input').fill(nowhere)
    await page.locator('#use-path').click()
    const text = `using that game folder: Folder does not exist: ${nowhere}`
    await expect(refused).toHaveText(text)
    await expect.poll(() => said).toContain(`[refusal] ${text}`)
    await expect.poll(() => sessionLogs(started)).toContain(`[refusal] ${text}`)
    expect(launched.errors).toEqual([])

    // A second try answers the first, so the strip holds the one that is true now.
    await page.locator('#path-input').fill(ROOT)
    await page.locator('#use-path').click()
    await expect(refused).toHaveText(`using that game folder: warhogs_.exe not found in: ${ROOT}`)
    await expect(page.locator('#select-dir')).toBeVisible()

    await page.locator('#path-input').fill(FAKE_GAME)
    await page.locator('#use-path').click()
    await expect(page.locator('#select-dir')).toBeHidden()
    await expect(refused).toHaveCount(0)
    expect(launched.errors.filter((error) => error.includes('game folder'))).toEqual([])
  } finally {
    await launched.app.close()
  }
})

test('with no game folder yet nothing is reported, and a cold start still has its sounds', async () => {
  // audio/bank.ts, audio/menuClick.ts: asked for before there was a folder, each
  // load failed and the failure was kept, so a first run's battles and pauses were
  // silent until the next launch.
  test.setTimeout(60_000)
  const envFile = path.join(ROOT, 'cold.env')
  const launched = await launchApp({ envFile })
  try {
    const { page } = launched
    await expect(page.locator('#select-dir')).toBeVisible()
    await expect(page.locator('#failures .failure-line')).toHaveCount(0)
    expect(launched.errors).toEqual([])

    await page.locator('#path-input').fill(GAME_DIR)
    await page.locator('#use-path').click()
    await expect(page.locator('#menu')).toBeVisible()
    await openBattle(page, 'CAMP')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { pauseClickLoaded?(): boolean } }).pow
          return pow && pow.pauseClickLoaded ? pow.pauseClickLoaded() : false
        })
      )
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { sfx?: { list(): unknown[] } } }).pow
          return pow && pow.sfx ? pow.sfx.list().length : 0
        })
      )
      .toBeGreaterThan(0)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})

/** `pow.open`, as an action, and how it ended (src/renderer/src/actions/actions.ts). */
const openAction = (page: Page, map: string): Promise<ActionEnd> =>
  page.evaluate((wanted) => {
    const pow = (window as unknown as { pow?: { open?(map: string, drop: boolean): Promise<ActionEnd> } }).pow
    if (!pow?.open) throw new Error('pow.open is missing — is the app up?')
    return pow.open(wanted, false)
  }, map)

test('a battle that will not load ends its action as failed, not refused', async () => {
  // failures.md, "Kinds of failure": "not found" where the thing should be there
  // is not a refusal. The fabricated install has no Maps/CAMP.PMG, which every
  // install ships (ui/battle/open.ts, `start`; main.ts, `openBattle`).
  const expected = /^\[failure\] opening CAMP: /
  // …and what every open loads beside the map: the pause menu's click
  // (audio/menuClick.ts) and the dashboard (ui/hud.ts), neither on this install.
  const noClick = /^\[failure\] loading the menu click: /
  const noDashboard = /^\[failure\] loading the dashboard: /
  const launched = await launchApp({
    envFile: ENV_FILE,
    expected: [...FAKE, noClick, noDashboard, expected]
  })
  try {
    const { page } = launched
    await expect(line(page, 'loading the menu art')).toBeVisible()
    const end = await openAction(page, 'CAMP')
    expect(end).toMatchObject({ name: ActionName.OpenBattle, outcome: ActionOutcome.Failed })
    await expect(line(page, 'opening CAMP')).toBeVisible()
    await expect.poll(() => launched.errors.filter((e) => expected.test(e)).length).toBe(1)
  } finally {
    await launched.app.close()
  }
})

test('a battle that fails between two of its pieces lets go of them, and the next one opens', async () => {
  // failures.md, "Kinds of failure"; issue #1492 R3: "what was made is let go,
  // and nothing goes on building". A canvas that will not paint is the blasts'
  // art not made (three/effects.ts, `createEffectArt`), with the ground and the squads up.
  const realEnv = path.join(ROOT, 'real.env')
  writeFileSync(realEnv, `GAME_DIR=${GAME_DIR}\n`)
  const expected = /^\[failure\] opening CAMP: no paint$/
  const launched = await launchApp({ envFile: realEnv, expected: [expected] })
  try {
    const { page } = launched
    await expect(page.locator('#menu')).toBeVisible()
    const canvas = await page.evaluateHandle(() => {
      const context = CanvasRenderingContext2D.prototype
      const { createRadialGradient } = context
      context.createRadialGradient = () => {
        throw new Error('no paint')
      }
      return { mend: () => Object.assign(context, { createRadialGradient }) }
    })

    const end = await openAction(page, 'CAMP')
    expect(end).toMatchObject({ name: ActionName.OpenBattle, outcome: ActionOutcome.Failed, reason: 'no paint' })
    await expect(line(page, 'opening CAMP: no paint')).toBeVisible()
    await expect(page.locator('#menu')).toBeVisible()
    await expect(page.locator('#battle')).toBeHidden()

    // Nothing of the failed one is left: the next is drawn, and stepped.
    await canvas.evaluate(({ mend }) => void mend())
    await openBattle(page, 'CAMP')
    expect(launched.errors.filter((e) => !expected.test(e))).toEqual([])
  } finally {
    await launched.app.close()
  }
})

test('a battle whose shader does not compile fails as any other load does, and the next one opens', async () => {
  // failures.md, "Kinds of failure"; the level that will not open goes back to
  // where its page came from (docs/facts/loading-page.md § The bar). The driver
  // is given a real bad shader, one of the scene's several, so what is refused
  // is the driver's own answer (src/renderer/src/three/shaders.ts). It is the lit
  // models' (three/objectMaterial.ts), which three counts among its `basic` ones;
  // the loading page's own pig is not lit and keeps its shader.
  test.setTimeout(60_000)
  const realEnv = path.join(ROOT, 'real.env')
  writeFileSync(realEnv, `GAME_DIR=${GAME_DIR}\n`)
  const expected = /^\[failure\] opening \S+: the basic shader did not compile: /
  const launched = await launchApp({ envFile: realEnv, expected: [expected] })
  try {
    const { page } = launched
    await expect(page.locator('#menu')).toBeVisible()
    const driver = await page.evaluateHandle(() => {
      const gl = WebGL2RenderingContext.prototype
      const { shaderSource } = gl
      gl.shaderSource = function (shader, source) {
        const bad = source.includes('varying vec3 vObjectLight;')
        shaderSource.call(this, shader, bad ? `${source}\nthis is no shader` : source)
      }
      return { mend: () => Object.assign(gl, { shaderSource }) }
    })

    // Under the loading page: back to the main menu, a skirmish's way out.
    await choose(page, 'MULTI-PLAYER')
    await expect(page.locator('#multiplayer')).toBeVisible()
    await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
    await choose(page, 'DONE', 'multiPlayer')
    await expect(page.locator('#levelselect')).toBeVisible()
    await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
    await choose(page, 'PLAY PEN', 'levelSelect')
    await passSides(page)
    // The side screens leave first, as e2e/001/multiplayer-load-page.spec.ts has it.
    await expect(line(page, 'did not compile')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#menu')).toBeVisible()
    await expect(page.locator('#battle')).toBeHidden()

    // …and as an action: failed, with the driver's word for it.
    const end = await openAction(page, 'CAMP')
    expect(end).toMatchObject({ name: ActionName.OpenBattle, outcome: ActionOutcome.Failed })
    expect(end.reason).toMatch(/^the basic shader did not compile: ./)
    await expect(line(page, 'opening CAMP: the basic shader did not compile')).toBeVisible()
    await expect.poll(() => launched.errors.filter((e) => expected.test(e)).length).toBe(2)
    expect(launched.errors.filter((e) => !expected.test(e))).toEqual([])

    // Nothing of the failed one is left behind, its bad program included.
    await driver.evaluate(({ mend }) => void mend())
    await openBattle(page, 'CAMP')
  } finally {
    await launched.app.close()
  }
})

test('a battle that loses the graphics while its shaders compile fails, and does not hang', async () => {
  // The same, with no driver left to answer: the context is lost for real, by
  // the extension made for trying it.
  const realEnv = path.join(ROOT, 'real.env')
  writeFileSync(realEnv, `GAME_DIR=${GAME_DIR}\n`)
  const expected = /^\[failure\] opening CAMP: the WebGL context was lost$/
  const launched = await launchApp({ envFile: realEnv, expected: [expected] })
  try {
    const { page } = launched
    await expect(page.locator('#menu')).toBeVisible()
    await holdShaders(page)
    const opening = openAction(page, 'CAMP')
    await shadersAwaited(page)
    const graphics = await page.evaluateHandle(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#battle-canvas canvas:not(#battle-hud)')
      const gl = canvas === null ? null : canvas.getContext('webgl2')
      const lose = gl === null ? null : gl.getExtension('WEBGL_lose_context')
      if (canvas === null || lose === null) throw new Error('the battle has no WebGL to lose')
      const back = new Promise<void>((done) => canvas.addEventListener('webglcontextrestored', () => done()))
      lose.loseContext()
      return { restore: () => (lose.restoreContext(), back) }
    })
    await letShadersGo(page)

    expect(await opening).toMatchObject({ outcome: ActionOutcome.Failed, reason: 'the WebGL context was lost' })
    await expect(line(page, 'opening CAMP: the WebGL context was lost')).toBeVisible()
    await expect(page.locator('#menu')).toBeVisible()

    // With the graphics back the same battle opens.
    await graphics.evaluate(({ restore }) => restore())
    await openBattle(page, 'CAMP')
  } finally {
    await launched.app.close()
  }
})

test('a battle refused by its own rule ends its action as refused, by name', async () => {
  // failures.md, "A refusal is not a failure". The six `GEN*` files are texture
  // sets that carry no spawn markers (main.ts, `CAMPAIGN`'s note), so the open
  // says no by a rule of the game's own (ui/battle/open.ts, `start`).
  const realEnv = path.join(ROOT, 'real.env')
  writeFileSync(realEnv, `GAME_DIR=${GAME_DIR}\n`)
  const launched = await launchApp({ envFile: realEnv })
  try {
    const { page } = launched
    const said: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'info') said.push(message.text())
    })
    await expect(page.locator('#menu')).toBeVisible()
    const reason = 'GENCHALK carries no spawn markers — nothing to field'
    const end = await openAction(page, 'GENCHALK')
    expect(end).toMatchObject({ name: ActionName.OpenBattle, outcome: ActionOutcome.Refused })
    expect(end.reason).toBe(reason)
    await expect(page.locator('#failures .failure-line.refusal')).toHaveText(`opening GENCHALK: ${reason}`)
    await expect.poll(() => said).toContain(`[refusal] opening GENCHALK: ${reason}`)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})
