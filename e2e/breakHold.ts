// A LOAD HELD BETWEEN TWO OF ITS PIECES, at the browser's own door: a battle's
// load lets the thread go there with `scheduler.postTask`
// (src/renderer/src/pieces/letGo.ts), and while the breaks are held the page is
// not given the task it asked for. So a spec stands in any break for as long as
// it needs to look, leave or open another battle. The app has no part in it.

import type { Page } from '@playwright/test'

interface Hold {
  /** How many breaks were asked for since the hold. */
  asked: number
  /** The ones standing, the first asked for first. */
  held: (() => void)[]
  /** Whether a break asked for from now on is let through at once, and only
   * counted. */
  running: boolean
  letGo(): void
}

declare global {
  interface Window {
    breakHold?: Hold
  }
}

/** Hold every break from here on, until it is let through. */
export const holdBreaks = (page: Page): Promise<void> =>
  page.evaluate(() => {
    if (window.breakHold !== undefined) throw new Error('the breaks are held already')
    const postTask = scheduler.postTask
    const hold: Hold = {
      asked: 0,
      held: [],
      running: false,
      letGo() {
        Object.assign(scheduler, { postTask })
        delete window.breakHold
        for (const go of hold.held.splice(0)) go()
      }
    }
    const held = <T>(work: () => T, options?: SchedulerPostTaskOptions): Promise<T> => {
      hold.asked += 1
      const go = (): Promise<T> => postTask.call(scheduler, work, options) as Promise<T>
      if (hold.running) return go()
      return new Promise<void>((through) => hold.held.push(through)).then(go)
    }
    Object.assign(scheduler, { postTask: held })
    window.breakHold = hold
  })

/** Let the browser answer for itself again, the breaks standing among them.
 * Nothing to do when nothing is held. */
export const letBreaksGo = (page: Page): Promise<void> => page.evaluate(() => window.breakHold?.letGo())

/** Resolves once `count` breaks stand: one a load. */
export const breaksStanding = async (page: Page, count = 1): Promise<void> => {
  await page.waitForFunction((wanted) => {
    if (window.breakHold === undefined) throw new Error('the breaks are not held')
    return window.breakHold.held.length === wanted
  }, count)
}

/** The break standing let through, and the load's next one reached. */
export const nextBreak = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const go = window.breakHold?.held.shift()
    if (go === undefined) throw new Error('no break stands')
    go()
  })
  await breaksStanding(page)
}

/** Every break asked for from here on let through, and counted. The ones that
 * stand stay standing: a load is held in its break, and another runs past it. */
export const letNewBreaksRun = (page: Page): Promise<void> =>
  page.evaluate(() => {
    if (window.breakHold === undefined) throw new Error('the breaks are not held')
    window.breakHold.running = true
  })

/** …and the ones standing let through, with every one after them. */
export const letStandingRun = async (page: Page): Promise<void> => {
  await letNewBreaksRun(page)
  await page.evaluate(() => {
    for (const go of window.breakHold?.held.splice(0) ?? []) go()
  })
}

/** How many breaks were asked for since they were held. */
export const breaksAsked = (page: Page): Promise<number> =>
  page.evaluate(() => {
    if (window.breakHold === undefined) throw new Error('the breaks are not held')
    return window.breakHold.asked
  })
