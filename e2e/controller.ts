// Driving the game the way a player does — through the app's own controller
// (src/renderer/src/input/controller.ts), exposed as `window.pow.controller`.
//
// Specs call these instead of synthesising key events: a test then exercises
// the real control path, and a broken keybinding or a controller regression
// shows up as a failing test rather than a passing one that drove a private
// back door (docs/testing.md).

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PregameItem } from '../src/lib/game/pregameCard'
import { advance, onHeldClock } from './heldClock'

export type Action =
  | 'walkForward'
  | 'walkBack'
  | 'turnLeft'
  | 'turnRight'
  | 'jump'
  // ACTION // CANCEL: a door, the weapon put away, the skill menu shut
  // (input/actions.ts).
  | 'action'
  | 'fire'
  | 'aimMode'
  | 'aimUp'
  | 'aimDown'
  | 'skills'
  // PAGE UP as the network battle's chat key (input/actions.ts).
  | 'chatLine'
  | 'endTurn'
  // PAUSE, ESC by default: the pause and its menu (lib/game/pauseMenu.ts).
  | 'pause'
  | 'menuUp'
  | 'menuDown'
  | 'menuLeft'
  | 'menuRight'
  // The pad's SELECT; RETURN is `menuReturn`, the select and its click
  // (input/returnKey.ts).
  | 'menuSelect'
  | 'menuReturn'
  // BACKSPACE, the back routine, and ESC, which goes its own way
  // (lib/game/backLinks.ts, `frontend/escape-and-pause.md`).
  | 'menuBack'
  | 'menuEscape'
  | 'assets'
  // One of the player's sixteen bound keys, held: what leaves a film
  // (input/actions.ts, ui/film.ts).
  | 'boundControl'
  // ESC's skip-the-rest flag, which the cold start hears besides the bound
  // key ESC also is (input/actions.ts, ui/coldStart.ts).
  | 'skipRest'

/**
 * Drive one method, then WAIT OUT A FRAME before handing control back.
 *
 * The battle reads its controls once a frame now (`input/battleInput.ts`), so a
 * press that returned immediately would let the spec ask the game about a key it
 * had not looked at yet — `chooseSkill` is the sharp case, since it presses and
 * then reads `holding` on the very next round trip. Two frames rather than one
 * because the scene's loop queues its next callback at the top of the current
 * one, so the first frame we see may already be under way.
 *
 * On a held clock (e2e/heldClock.ts) no frame comes by itself, so the two are
 * STEPPED — as in every wait for a state in this file, `frame()` in each.
 *
 * `frames` is 0 for `hold` alone, which steps the frames itself.
 */
const call = (page: Page, method: string, action: Action, frames = 2): Promise<void> =>
  page.evaluate(
    async (o) => {
      const pow = (window as unknown as { pow?: { controller: Record<string, (a: string) => void> } }).pow
      if (!pow?.controller) throw new Error('window.pow.controller is missing — is the app built?')
      const frame = (): Promise<void> =>
        window.heldClock ? window.heldClock.frame() : new Promise((resolve) => requestAnimationFrame(() => resolve()))
      pow.controller[o.method](o.action)
      for (let waited = 0; waited < o.frames; waited++) await frame()
    },
    { method, action, frames }
  )

export const press = (page: Page, action: Action): Promise<void> => call(page, 'press', action)
export const release = (page: Page, action: Action): Promise<void> => call(page, 'release', action)
export const tap = (page: Page, action: Action): Promise<void> => call(page, 'tap', action)

/**
 * Hold an action for `ms` of the GAME's time, then release — one player
 * "stroke". The clock is held for it, so exactly `ms` of the battle's steps
 * run with the key down, however busy the machine is; one that was running
 * runs on after it.
 */
export const hold = (page: Page, action: Action, ms: number): Promise<void> =>
  onHeldClock(page, async () => {
    await call(page, 'press', action, 0)
    try {
      await advance(page, ms)
    } finally {
      await release(page, action)
    }
  })

/** Release everything, so one spec's held keys never leak into the next. */
export const releaseAll = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { controller: { releaseAll(): void } } }).pow
    pow?.controller.releaseAll()
  })

/** Where the acting pig is, straight from the scene (three/battle.ts). */
export const debugState = (
  page: Page
): Promise<{ x: number; z: number; heading: number; nodeY: number }> =>
  page.evaluate(() => {
    const pow = (
      window as unknown as {
        pow?: {
          debug?: {
            currentPig(): { x: number; z: number }
            currentHeading(): number
            currentNodeY(): number
          }
        }
      }
    ).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    const at = pow.debug.currentPig()
    return { x: at.x, z: at.z, heading: pow.debug.currentHeading(), nodeY: pow.debug.currentNodeY() }
  })

export interface HudState {
  turn: number
  side: string
  pig: string
  health: number
  seconds: number
  /** Whether the acting pig is IN the water — its feet against the waterline,
   * so a pig on a bridge over water is not (lib/game/locomotion.ts). */
  swimming: boolean
  /** How far the name plates are faded in, 0 to 255 (lib/game/platesUp.ts). */
  plates: number
  /** Whether the turn has not begun yet (lib/game/game.ts). */
  starting: boolean
  /** Whether that beat takes an answer yet: false for its first half
   * second and while the sergeant's line plays (docs/facts/turn-start-card.md). */
  startingSettled: boolean
  /** Whether a side is missing its turn, the card ">S MISSES A TURN!" up
   * (lib/game/battle/missedTurn.ts). */
  missing: boolean
  /** Whether PIG SELECTION stands, under the SELECT PIG option
   * (lib/game/battle/selection.ts). */
  selecting: boolean
  /** The PREGAME CARD's lit item while it stands, or null
   * (lib/game/battle/pregame.ts). */
  pregame: PregameItem | null
}

/** Take `item` on the pregame card a generated level opens on. */
export async function takeCard(page: Page, item: PregameItem): Promise<void> {
  await expect.poll(async () => (await hud(page)).pregame, { message: 'the pregame card' }).toBe(PregameItem.Play)
  // LEFT does nothing on the first item: the frames it waits are the battle's
  // first pass, which takes no press of the acting side's own (0x48F19C).
  await tap(page, 'turnLeft')
  if (item === PregameItem.Another) {
    await tap(page, 'turnRight')
    expect((await hud(page)).pregame).toBe(PregameItem.Another)
  }
  await tap(page, 'fire')
}

/**
 * What the dashboard is saying. It says it in brass and in the game's own
 * letters, which no assertion can read, so the STATE comes from here and the
 * pixels are asserted separately (002/hud.spec.ts).
 */
export const hud = (page: Page): Promise<HudState> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: { hud(): HudState } } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return pow.debug.hud()
  })

/**
 * Watch the acting pig for up to `ms` of the game's time and return the highest
 * it got — game space is Y-down, so the smallest nodeY — stopping the moment it
 * passes `above`. The clock is held for it, so the same frames are seen every
 * time, and a clock that ran runs on after it.
 *
 * Stopping early matters: the caller usually wants to let go of the controls
 * while the pig is still in the air.
 */
export const peakNodeY = (page: Page, above: number, ms: number): Promise<number> =>
  onHeldClock(page, () =>
    page.evaluate(
      async (o) => {
        const { pow, heldClock } = window
        if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
        if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
        let peak = Infinity
        const deadline = performance.now() + o.ms
        do {
          await heldClock.frame()
          peak = Math.min(peak, pow.debug.currentNodeY())
        } while (peak >= o.above && performance.now() < deadline)
        return peak
      },
      { above, ms }
    )
  )

/**
 * Wait out the level's opening drop, and resolve the frame it ends.
 *
 * A map whose squad parachutes in spends about five seconds with nobody on
 * the ground and the turn clock stopped (lib/game/parachute.ts), so a spec
 * that starts driving before this has resolved is driving nothing. Every
 * entry into a battle goes through here — `startGame` and `swapMap` alike.
 *
 * Watched IN THE PAGE, every animation frame, for the same reason `peakNodeY`
 * is: polling from the test backs off to a sample a second, and this wants to
 * hand control back the moment the last pig stands up. `ms` is a backstop —
 * it rejects rather than carrying on, so a drop that never lands fails the
 * spec instead of quietly making it flaky.
 */
export const landed = (page: Page, ms = 30_000): Promise<void> =>
  page.evaluate(
    async (limit) => {
      const pow = (window as unknown as { pow?: { debug?: { dropIn(): { running: boolean } } } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
      const frame = (): Promise<void> =>
        window.heldClock ? window.heldClock.frame() : new Promise((resolve) => requestAnimationFrame(() => resolve()))
      const deadline = performance.now() + limit
      await frame()
      while (pow.debug.dropIn().running) {
        if (performance.now() >= deadline) throw new Error('the drop-in never landed')
        await frame()
      }
    },
    ms
  )

/**
 * The console map selector (`pow.swapMap`), with the new level's drop waited
 * out — a swap restarts the battle, so it opens the same way New Game does.
 * A refused swap leaves the running battle alone and has nothing to wait for.
 */
export async function swapMap(page: Page, name?: string): Promise<boolean> {
  const swapped = await page.evaluate((wanted) => {
    const pow = (window as unknown as { pow?: { swapMap?(name?: string): Promise<boolean> } }).pow
    if (!pow?.swapMap) throw new Error('pow.swapMap is missing — is the battle module loaded?')
    return pow.swapMap(wanted)
  }, name)
  if (swapped) {
    await landed(page)
    await beginTurn(page)
  }
  return swapped
}

/**
 * Start the turn now, skipping the beat the original waits out at the top of
 * it (lib/game/game.ts). A player skips it by pressing anything; a spec
 * cannot, because every key also drives the pig — and ten seconds a turn,
 * over a suite this size, is a minute and a half of watching nothing.
 *
 * The spec that is ABOUT the beat does not use this (002/battle.spec.ts).
 */
export const beginTurn = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: { beginTurn(): void } } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    pow.debug.beginTurn()
  })

/**
 * Wait out a turn that ended BY ITSELF, and get the next one running.
 *
 * Using a weapon ends a turn now (`lib/game/spend.ts`), so a spec that fires and
 * then wants to carry on — walk into a crate, take something else in hand — is a
 * spec that has to come through here first. Both beats are cut the way `skipTurn`
 * cuts them: mode 13's wait at the end, then the "press any key" at the top.
 *
 * `ms` is how long the blow itself is given to finish; a dummy coming apart and a
 * crate coming down under a canopy is several seconds of it.
 */
export async function nextTurn(page: Page, ms = 9000): Promise<void> {
  await cutTurnBeat(page, ms)
  await beginTurn(page)
}

/** Put the acting pig somewhere specific, facing somewhere specific. Not a
 * player move — the scene exposes it purely so a spec can set up a situation
 * (three/battle.ts). */
export const warp = (page: Page, x: number, z: number, heading: number): Promise<void> =>
  page.evaluate(
    (at) => {
      const pow = (
        window as unknown as {
          pow?: { debug?: { warp(x: number, z: number, heading: number): void } }
        }
      ).pow
      if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
      pow.debug.warp(at.x, at.z, at.heading)
    },
    { x, z, heading }
  )

/**
 * Wait until the weapon in hand is OUT and the pig may use it.
 *
 * exe: weapons/fire/may-act.md, 0x467A10..0x467ABD — `Pig::MayAct` is false
 * from the pick to the end of the draw, SKIP TURN's included, and a press
 * before that is lost (lib/game/mayAct.ts). So a spec that takes a skill and
 * presses FIRE waits here in between, as a player does. The turn has to be
 * running: nothing is drawn behind the card.
 */
export const weaponOut = (page: Page, ms = 10_000): Promise<void> =>
  page.evaluate(async (limit) => {
    const pow = (window as unknown as { pow?: { debug?: { mayAct(): boolean } } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    const frame = (): Promise<void> =>
      window.heldClock ? window.heldClock.frame() : new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const deadline = performance.now() + limit
    while (!pow.debug.mayAct()) {
      if (performance.now() >= deadline) throw new Error('the weapon never came out: the pig may not act')
      await frame()
    }
  }, ms)

/**
 * Wait until the training instructor has finished what he is saying.
 *
 * exe: speech/line-handle.md § When no line starts (0x43AF85..0x43AF98) — a
 * pig's line asked for while he talks is not said at all, and the pig's next
 * one is the line after it (0x469449, 0x4694A1). So a spec that listens for a
 * line on the training ground waits here before the press that asks for it.
 * The limit is past his longest clip, 30.6 s (Speech/Sku1/Train1, tr1_en24).
 */
export const instructorDone = (page: Page, ms = 35_000): Promise<void> =>
  page.evaluate(async (limit) => {
    const { pow } = window
    if (!pow || !pow.saying) throw new Error('no battle scene is up — window.pow.saying is missing')
    if (window.heldClock && window.heldClock.held()) {
      throw new Error('he talks on the sound\'s own time, which no held clock stops: wait for him before holding it')
    }
    const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const deadline = performance.now() + limit
    while (pow.saying() !== 0) {
      if (performance.now() >= deadline) throw new Error(`the instructor is still on clip ${pow.saying()}`)
      await frame()
    }
  }, ms)

/** What the acting pig has chosen out of the skill menu, or null. */
export const holding = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: { holding(): number | null } } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return pow.debug.holding()
  })

/**
 * Walk the open menu's cursor from a filled cell to `to`, a press a step: to the
 * row's start, down or up, and across. The cursor stops at the grid's edge, and
 * goes on to SKIP TURN where the next cell is empty (exe: 0x493077..0x4932DE,
 * unit/skillMenuCursor.spec.ts).
 */
export async function walkMenu(page: Page, from: number, to: number): Promise<void> {
  const row = (cell: number): number => Math.floor(cell / 4)
  const times = async (count: number, action: Action): Promise<void> => {
    for (let step = 0; step < count; step++) await tap(page, action)
  }
  await times(from % 4, 'turnLeft')
  await times(row(to) - row(from), 'walkBack')
  await times(row(from) - row(to), 'walkForward')
  await times(to % 4, 'turnRight')
}

/**
 * Take a particular SKILL in hand through the real menu.
 *
 * By skill and not by cell, deliberately. The menu's cells hold whatever the
 * pig is carrying plus SKIP TURN, so which one a fixed number of cursor moves
 * lands on depends on what has been collected — and a spec that assumes a
 * position passes alone and fails in a full run, which is exactly what
 * happened. This opens the menu, takes what is under the cursor with FIRE //
 * SELECT, and if it is the wrong thing, opens it again and tries the next
 * cell. Every opening puts the cursor back on the first cell (exe:
 * `Game::ClearMenu`, 0x492FFD), so try `step` walks to cell `step` from there.
 * Each press waits out its frame (`call`): the menu opens on one pass and is
 * chosen from on a later one, as in the exe. Not for a pig that holds 53 MEDIC
 * or 55 HIDE ahead of what is wanted: trying their cell uses them.
 */
export async function chooseSkill(page: Page, skill: number, cells = 12): Promise<boolean> {
  for (let step = 0; step < cells; step++) {
    await press(page, 'skills')
    await walkMenu(page, 0, step)
    await tap(page, 'fire')
    if ((await holding(page)) === skill) {
      await weaponOut(page)
      return true
    }
  }
  return false
}

// The renderer declares `window.pow` too (input/controller.ts). These specs
// are compiled in the same project, so re-declaring it would clash — the
// evaluate() callbacks above reach it through a local shape instead.

/**
 * End the acting pig's turn the way a player must: SKIP TURN is a SKILL, taken in
 * hand and then USED with the fire key. There is no key that ends a turn on its
 * own any more — play asked for Enter gone and for the skill to apply on FIRE
 * rather than on being chosen (`lib/game/controls.ts`).
 *
 * The `endTurn` action still exists as the dashboard button's own path, and all it
 * does is put the skill in hand; the press-and-release after it is what applies it.
 */
export async function skipTurn(page: Page, options: { beat?: boolean } = {}): Promise<void> {
  await tap(page, 'endTurn')
  await weaponOut(page)
  await press(page, 'fire')
  await release(page, 'fire')
  // …and then the BEAT at the end of the turn is cut short, unless the caller
  // wants it. A turn now hands over through the exe's mode 13 — fifteen
  // quiet frames, longer if anybody has to swim out of the water
  // (lib/game/walkAway.ts) — and a spec that ends four turns to get somewhere
  // should not be paying for four of them. `002/drown.spec.ts` is the one that
  // is about the beat, and it drives the keys itself instead of coming here.
  if (options.beat !== true) await cutTurnBeat(page)
}

/**
 * Cut the end-of-turn beat, once it is running.
 *
 * Polled rather than fired blind: the press above only reaches the rules on the
 * next engine step, so the beat may not have started yet when this is called.
 * One that has not come in `ms` fails the test here.
 */
export const cutTurnBeat = (page: Page, ms = 3000): Promise<void> =>
  page.evaluate(async (limit) => {
    const pow = (
      window as unknown as {
        pow?: { debug?: { walkAway(): unknown; cutTurnBeat(): void } }
      }
    ).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    const frame = (): Promise<void> =>
      window.heldClock ? window.heldClock.frame() : new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const deadline = performance.now() + limit
    do {
      await frame()
      if (pow.debug.walkAway() !== null) {
        pow.debug.cutTurnBeat()
        return
      }
    } while (performance.now() < deadline)
    throw new Error(`the turn never came to its end in ${limit} ms`)
  }, ms)
