// Driving a frontend screen the way a player does.
//
// The frontend is drawn on a canvas in the game's own art, so there is no
// button to click: a spec moves the lit bar with the controller, exactly as
// the keyboard does, and reads the screen back through `window.pow`.
//
// There is more than one such screen — the main menu and OPTIONS are the
// same machine wearing different labels (src/renderer/src/ui/barScreen.ts),
// SELECT TEAM and MULTI-PLAYER the same kind-2 layout (ui/kindTwo.ts) — so
// every helper takes WHICH, and defaults to the menu.

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { beginTurn, landed, tap } from './controller'
import { advance, onHeldClock } from './heldClock'
import { passLoadingPig } from './loadingPig'
import type { EngineLevels } from '../src/lib/game/volumeControl'

/** Which screen's bars to read. The names are the `window.pow` keys. */
export type Screen =
  | 'menu'
  | 'onePlayer'
  | 'options'
  | 'volumeControl'
  | 'controllerSetup'
  | 'credits'
  | 'loadScreen'
  | 'saveScreen'
  | 'cheatLevelSelect'
  | 'askTraining'
  | 'reallyQuit'
  | 'reallyQuitApp'
  | 'sureQuit'
  | 'debrief'
  | 'teamScreen'
  | 'nameScreen'
  | 'playerScreen'
  | 'pigMenu'
  | 'careerPath'
  | 'multiPlayer'
  | 'levelSelect'
  | 'sideScreen'
  | 'netConnect'
  | 'netGames'
  | 'netPlayers'

interface ScreenHooks {
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
}

type PowScreens = { pow?: Partial<Record<Screen, ScreenHooks>> }

/** Which bar is lit. */
export const selection = (page: Page, screen: Screen = 'menu'): Promise<number> =>
  page.evaluate((which) => {
    const hooks = (window as unknown as PowScreens).pow?.[which]
    if (!hooks) throw new Error(`${which} is not up — window.pow.${which} is missing`)
    return hooks.selected()
  }, screen)

/** What the bars say, in order, straight out of fetext. */
export const labels = (page: Page, screen: Screen = 'menu'): Promise<string[]> =>
  page.evaluate((which) => {
    const hooks = (window as unknown as PowScreens).pow?.[which]
    if (!hooks) throw new Error(`${which} is not up — window.pow.${which} is missing`)
    return hooks.labels()
  }, screen)

/** What each bar says on the RIGHT — null where it carries no setting. */
export const values = (page: Page, screen: Screen = 'menu'): Promise<(string | null)[]> =>
  page.evaluate((which) => {
    const hooks = (window as unknown as PowScreens).pow?.[which]
    if (!hooks) throw new Error(`${which} is not up — window.pow.${which} is missing`)
    return hooks.values()
  }, screen)

/** VOICES as the army holds it and the sound engine's speech flag: VOLUME
 * CONTROL's row 3 and what the row is applied to (ui/volumeControl.ts). */
export const voices = (page: Page): Promise<{ army: string | null; engine: boolean }> =>
  page.evaluate(() => {
    const { pow } = window as unknown as {
      pow: { volumeControl: { values(): (string | null)[]; engine(): { speech: boolean } } }
    }
    return { army: pow.volumeControl.values()[3], engine: pow.volumeControl.engine().speech }
  })

/** The levels the sound engine stands at (audio/mixer.ts, `engineMix`). */
export const engineSound = (page: Page): Promise<EngineLevels> =>
  page.evaluate(() => {
    const { pow } = window as unknown as { pow: { volumeControl: { engine(): EngineLevels } } }
    return pow.volumeControl.engine()
  })

/** A bar as a failure names it: its row and what it says. */
function bar(bars: string[], row: number): string {
  const label = bars[row]
  return label === undefined || label.length === 0 ? `${row} (blank)` : `${row} (${label})`
}

/** The bar one press should light: the next one, wrapping at both ends as
 * the menus do (e2e/001/menu.spec.ts walks the wrap). */
function nextBar(bars: string[], from: number, action: 'menuUp' | 'menuDown'): string {
  if (bars.length === 0) return 'the next bar, on a screen with no labels'
  const step = action === 'menuDown' ? 1 : -1
  return bar(bars, (from + step + bars.length) % bars.length)
}

/**
 * One bar up or down. The press takes at once — nothing on the original's
 * menu gates one — but the screen may not be LISTENING yet, so this presses
 * until the bar moves. Its bound is the suite's assertion timeout
 * (`playwright.config.ts`): a bar that never moves fails there, naming the
 * bar it stayed on and the one it expected, instead of waiting out the
 * test's own timeout.
 */
export async function nudge(
  page: Page,
  action: 'menuUp' | 'menuDown',
  screen: Screen = 'menu'
): Promise<void> {
  const from = await selection(page, screen)
  const bars = await labels(page, screen)
  await expect
    .poll(
      () =>
        page.evaluate(
          (o) => {
            const pow = (window as unknown as PowScreens & {
              pow?: { controller: { tap(a: string): void } }
            }).pow
            if (!pow) throw new Error('window.pow is missing')
            const hooks = pow[o.screen] as ScreenHooks | undefined
            if (!hooks) throw new Error(`${o.screen} is not up — window.pow.${o.screen} is missing`)
            if (hooks.selected() === o.from) pow.controller.tap(o.action)
            return hooks.selected()
          },
          { action, from, screen }
        ),
      {
        message: `${action} on ${screen} never moved the lit bar off ${bar(bars, from)}: it expected ${nextBar(bars, from, action)}`,
        intervals: [50]
      }
    )
    .not.toBe(from)
}

/**
 * Move the lit bar onto the one with this label, and stop there.
 *
 * A SETTING is not chosen, it is nudged left and right, so lighting a bar and
 * choosing it are two different things — and a spec must never assume where
 * the cursor was left: a screen is come back to wherever the last spec put it,
 * and the suite's file order is not fixed (docs/testing.md, worker fixtures).
 */
export async function lightBar(
  page: Page,
  label: string,
  screen: Screen = 'menu'
): Promise<void> {
  // A screen paints before its WORDS arrive: the labels come out of
  // `fetext.bin` through the main process, so a spec that reaches it in the
  // first tenth of a second finds the bars with nothing written on them.
  // Only the first spec in a worker is ever fast enough to see it, which is
  // why it went unnoticed until one was added at the top of a file.
  await expect
    .poll(async () => (await labels(page, screen)).filter((one) => one.length > 0).length, {
      message: `the ${screen} bars are still blank`
    })
    .toBeGreaterThan(0)
  const bars = await labels(page, screen)
  const wanted = bars.indexOf(label)
  if (wanted < 0) throw new Error(`no ${screen} bar says ${label} — it has ${bars.join(', ')}`)
  for (let at = await selection(page, screen); at !== wanted; at = await selection(page, screen)) {
    await nudge(page, wanted > at ? 'menuDown' : 'menuUp', screen)
  }
  // And leave the machine SETTLED: a screen that is still driving in — or
  // still turning its plates over — refuses to be CHOSEN, which is the one
  // thing the original does gate (its leave arm only runs from a standstill).
  await standing(page, screen)
}

/** Wait until the screen stands still: SELECT and BACKSPACE are refused before
 * (`[0x512E48]`). */
export const standing = (page: Page, screen: Screen): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate((which) => {
          const hooks = (window as unknown as PowScreens).pow?.[which]
          return hooks ? hooks.flipping() : false
        }, screen),
      { message: `${screen} is still moving` }
    )
    .toBe(false)

/** BACKSPACE, once the screen stands: the back routine, to where the player
 * came from (lib/game/backLinks.ts). */
export async function goBack(page: Page, screen: Screen): Promise<void> {
  await standing(page, screen)
  await tap(page, 'menuBack')
}

/** Light the bar with this label, then choose it. */
export async function choose(
  page: Page,
  label: string,
  screen: Screen = 'menu'
): Promise<void> {
  await lightBar(page, label, screen)
  await tap(page, 'menuSelect')
}

/** Light row `row` of a screen, whatever it says: two TEAM rows of
 * MULTI-PLAYER can read alike. */
export async function lightRow(page: Page, row: number, screen: Screen): Promise<void> {
  for (let at = await selection(page, screen); at !== row; at = await selection(page, screen)) {
    await nudge(page, row > at ? 'menuDown' : 'menuUp', screen)
  }
  await standing(page, screen)
}

/** The word a MULTI-PLAYER slot can say. */
export type SlotWord = 'PLAYER' | 'CPU' | 'OFF'

/** MULTI-PLAYER's four slots set to `words`, a RIGHT at a time: the slots stand
 * from one visit to the next, wherever the last spec left them. */
export async function setSlots(page: Page, words: readonly [SlotWord, SlotWord, SlotWord, SlotWord]): Promise<void> {
  for (const [row, word] of words.entries()) {
    const says = async (): Promise<string> => (await labels(page, 'multiPlayer'))[row]
    if ((await says()).startsWith(word)) continue
    await lightRow(page, row, 'multiPlayer')
    for (let step = 0; step < 3 && !(await says()).startsWith(word); step++) await tap(page, 'menuRight')
    expect(await says(), `TEAM row ${row}`).toMatch(new RegExp(`^${word}`))
  }
}

/** Every side's PLAYER screen passed on NEXT PLAYER, where the light comes up,
 * to START GAME's battle. */
export async function passSides(page: Page): Promise<void> {
  await expect(page.locator('#sides')).toBeVisible()
  for (let side = 0; ; side++) {
    await expect.poll(() => sideOnScreen(page), { message: `side ${side}'s screen` }).toBe(side)
    await standing(page, 'sideScreen')
    const last = (await labels(page, 'sideScreen'))[3] === 'START GAME'
    await tap(page, 'menuSelect')
    if (last) break
  }
}

/** The side a MULTI-PLAYER PLAYER screen is for. */
export const sideOnScreen = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const view = (window as unknown as { pow?: { sideScreen?: { side(): number } } }).pow?.sideScreen
    if (!view) throw new Error('window.pow.sideScreen is missing')
    return view.side()
  })

/** From MULTI-PLAYER into a battle of two players: A and B PLAYER, C and D OFF,
 * DONE, an item of MULTI-PLAYER SELECT LEVEL, a level of its list, and the two
 * sides' PLAYER screens. */
export async function startSkirmish(page: Page, item: string, level: string): Promise<void> {
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, item, 'levelSelect')
  await choose(page, level, 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
}

/** FIELD CONDITIONS' rows as they stand (`pow.levelSelect.fields`). */
export const fieldStates = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const view = (window as unknown as { pow?: { levelSelect?: { fields(): number[] } } }).pow?.levelSelect
    if (!view) throw new Error('window.pow.levelSelect is missing')
    return [...view.fields()]
  })

/** From the MAIN MENU to FIELD CONDITIONS with the cursor in it: MULTI-PLAYER,
 * A and B PLAYER, DONE, then SELECT on LEVEL SETUP (record 17). */
export async function openFieldConditions(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'LEVEL SETUP', 'levelSelect')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: { levelSelect: { focus(): string } } }).pow.levelSelect.focus()), {
      message: 'SELECT on LEVEL SETUP never put the cursor in FIELD CONDITIONS'
    })
    .toBe('field')
}

/** FIELD CONDITIONS' row `row` stepped with RIGHT until it stands at `state`:
 * the rows stand for the whole run, wherever the last spec left them. */
export async function setFieldRow(page: Page, row: number, state: number): Promise<void> {
  await lightRow(page, row, 'levelSelect')
  for (let step = 0; step < 9 && (await fieldStates(page))[row] !== state; step++) {
    const before = (await fieldStates(page))[row]
    await tap(page, 'menuRight')
    await expect.poll(async () => (await fieldStates(page))[row], { message: `RIGHT never stepped FIELD CONDITIONS row ${row}` }).not.toBe(before)
  }
  expect((await fieldStates(page))[row], `FIELD CONDITIONS row ${row}`).toBe(state)
}

/** MAIN MENU, MULTI-PLAYER, two players' slots, DONE, GENERATE lit. DONE opens the level
 * select anew, so the screen is waited for: its bars read before that are the
 * last visit's. */
export async function openGenerate(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await lightBar(page, 'GENERATE', 'levelSelect')
}

/** How many battle opens have begun since the app started (`pow.opens`). */
export const opens = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { opens?(): number } }).pow
    if (!pow || !pow.opens) throw new Error('window.pow.opens is missing')
    return pow.opens()
  })

/**
 * How far apart a player's two presses of a double click land. Inside the
 * 500 ms Windows takes as a double click by default, and several frontend
 * ticks long (FRAME_SECONDS, 40 ms): the screen has taken the first press
 * before the second arrives, the way it does under a hand. Of the held clock,
 * so the ticks between are the same on a busy machine.
 */
const DOUBLE_CLICK_GAP_MS = 150

/** A real double click at `at`: two presses, the second carrying the click
 * count of two the system gives it. */
export async function doubleClick(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x, at.y)
  await onHeldClock(page, async () => {
    await page.mouse.down()
    await page.mouse.up()
    await advance(page, DOUBLE_CLICK_GAP_MS)
    await page.mouse.down({ clickCount: 2 })
    await page.mouse.up({ clickCount: 2 })
  })
}

/** The first of the six armies — `fetext` 25, and the one SELECT TEAM opens on. */
export const FIRST_ARMY = "TOMMY'S TROTTERS"

/**
 * The menu to the battle and no further — the walk a spec wants when the drop
 * itself, or the beat at the top of the first turn, is the subject.
 *
 * It is five screens deep now: ONE PLAYER opens the screen of that name, NEW
 * GAME opens SELECT TEAM, an army chosen there opens PLEASE NAME YOUR TEAM,
 * a name accepted raises the squad on the PLAYER screen, and START MISSION
 * there opens the battle.
 */
export async function toBattle(page: Page): Promise<void> {
  await raiseCampaign(page, TEST_TEAM)
  await startMission(page)
  await expect(page.locator('#battle')).toBeVisible()
}

/**
 * NEW GAME up to the squad on the PLAYER screen: ONE PLAYER, NEW GAME, the
 * first army, and `team` for its name. Nothing of it is on disk: `saveArmy`
 * puts it there.
 */
export async function raiseCampaign(page: Page, team: string): Promise<void> {
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await choose(page, FIRST_ARMY, 'teamScreen')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, team)
  await expect(page.locator('#player')).toBeVisible()
}

/** The squad has driven in, so it answers SELECT. */
export async function squadStands(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const hooks = (window as unknown as PowScreens).pow?.playerScreen
          return hooks ? hooks.flipping() : true
        }),
      { message: 'the player screen is still driving in' }
    )
    .toBe(false)
}

/** From the squad onto SAVE ARMY, the screen standing. */
export async function openSaveArmy(page: Page): Promise<void> {
  await squadStands(page)
  await choose(page, 'SAVE TEAM', 'playerScreen')
  await expect(page.locator('#save')).toBeVisible()
  await standing(page, 'saveScreen')
}

/** The squad saved into slot `row` the way a player does it, and the squad
 * back: SAVE TEAM, down to the slot, SELECT. The file is written by then. */
export async function saveArmy(page: Page, row: number): Promise<void> {
  await openSaveArmy(page)
  while ((await selection(page, 'saveScreen')) !== row) await nudge(page, 'menuDown', 'saveScreen')
  await tap(page, 'menuSelect')
  await expect(page.locator('#player')).toBeVisible()
}

/** What the suite calls its army. Capitals and nothing the alphabet lacks —
 * the original's grid has no lowercase and the fonts have no glyph for one. */
export const TEST_TEAM = 'TEST'

/**
 * Type a name and accept it, the way the remake lets a player do it — the
 * keyboard is `[deliberate]`, the original has only the grid, and the grid is
 * what `nameEntry.spec.ts` covers.
 */
export async function nameTeam(page: Page, name: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const hooks = (window as unknown as PowScreens).pow?.nameScreen
          return hooks ? hooks.flipping() : true
        }),
      { message: 'the name screen is still driving in' }
    )
    .toBe(false)
  await page.evaluate((text) => {
    const hooks = (window as unknown as { pow?: { nameScreen?: { type(c: string): void } } }).pow
      ?.nameScreen
    if (!hooks) throw new Error('the name screen is not up')
    for (const character of text) hooks.type(character)
  }, name)
  // ENTER is the last of the three keys past the alphabet's end.
  await page.evaluate(() => {
    const pow = (window as unknown as {
      pow?: { controller: { tap(a: string): void }; nameScreen?: { selected(): number } }
    }).pow
    if (!pow?.nameScreen) throw new Error('the name screen is not up')
    // Walk into the keys' column and down to ENTER. A row is ten letters
    // (frontend/name-entry.md § The shape), so the keys are the eleventh
    // step right at most.
    for (let i = 0; i < 11 && pow.nameScreen.selected() < 42; i++) pow.controller.tap('menuRight')
    for (let i = 0; i < 3 && pow.nameScreen.selected() !== 44; i++) pow.controller.tap('menuDown')
    pow.controller.tap('menuSelect')
  })
}

/**
 * The training ground — and then the level's opening drop, because CAMP's one
 * marker carries the parachute bit and nothing on the ground moves until its
 * pig is on it (`landed`).
 */
export async function startGame(page: Page): Promise<void> {
  await toBattle(page)
  await landed(page)
  // And past the beat at the top of the turn, which a player presses through
  // — see `beginTurn`. The spec that is about the beat opens the battle by
  // hand instead.
  await beginTurn(page)
}

/**
 * Off the squad to the MAIN MENU the way a player does it: ESC asks REALLY
 * QUIT? (record 24, `frontend/escape-and-pause.md`, 0x47ECE1), and ESC on
 * that box goes to record 1 (0x47ED5F) — as its YES does.
 */
export async function leaveSquad(page: Page): Promise<void> {
  await tap(page, 'menuEscape')
  await expect(page.locator('#reallyquit')).toBeVisible()
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
}

/** START MISSION on the player screen, which opens on it already lit — and
 * through PLAY TRAINING MISSION?, which a fresh campaign asks first. The
 * suite always answers YES: its battles are the training ground — which
 * skips the pig map (the exe's own gate) and briefs on `level0.bmp`, the
 * page that is also the loading screen. A key on the loaded page starts. */
export async function startMission(page: Page): Promise<void> {
  await squadStands(page)
  await tap(page, 'menuSelect')
  await expect(page.locator('#ask')).toBeVisible()
  await choose(page, 'YES', 'askTraining')
  // The training ground's load screen first: the squad dims and a grunt runs
  // across it (`pigmap/load-screen.md`, 0x4820E0, 0x47E8AC).
  await passLoadingPig(page)
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow?: { briefing?: { ready(): boolean } } }).pow
          return pow?.briefing ? pow.briefing.ready() : false
        }),
      { message: 'the briefing is still loading the level' }
    )
    .toBe(true)
  await tap(page, 'menuSelect')
}
