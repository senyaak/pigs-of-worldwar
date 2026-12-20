// PHASE 002 — THE TURN CLOCK'S TICK in the running app: the install's own
// S_CLOCK looping over a turn's last seconds, cut by the pause and begun again,
// and the one P_BOUNCE at the run-out.
//
// `[exe]` `anim/clock-tick.md`, 0x4907E6..0x490960 and 0x48FFF9..0x490050. Every
// second's level, the skills that stop it and the computer's turn are
// unit/clockTick.spec.ts; this one holds that what reaches the speakers is that:
// the page's own audio nodes are read, a source's loop, rate and gains.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, tap } from '../controller'
import { openBattle } from '../load'
import { loudness, mixed, panGains } from '../../src/renderer/src/audio/placing'

/** One source of the page's, as it is set now. */
interface Playing {
  loop: boolean
  seconds: number
  rate: number
  gain: number
  /** The two speakers' gains, or null for one that has no pan. */
  sides: number[] | null
  stopped: boolean
}

interface Spied {
  tickSpy?: { read(): Playing[]; off(): void }
}

/** Keep every source started from now on, with the gains it goes through. */
const spy = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const connect = AudioNode.prototype.connect
    const { start, stop } = AudioBufferSourceNode.prototype
    const next = new Map<AudioNode, AudioNode[]>()
    const started: AudioBufferSourceNode[] = []
    const stopped = new Set<AudioNode>()
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] instanceof AudioNode) next.set(this, [...(next.get(this) ?? []), to[0]])
      return (connect as (...all: unknown[]) => AudioNode).apply(this, to)
    } as typeof connect
    AudioBufferSourceNode.prototype.start = function (...all) {
      started.push(this)
      start.apply(this, all)
    }
    AudioBufferSourceNode.prototype.stop = function (...all) {
      stopped.add(this)
      stop.apply(this, all)
    }
    const gainOf = (node: AudioNode | undefined): number => (node instanceof GainNode ? node.gain.value : NaN)
    ;(window as unknown as Spied).tickSpy = {
      read: () =>
        started.map((source) => {
          const volume = (next.get(source) ?? [])[0]
          const after = next.get(volume) ?? []
          return {
            loop: source.loop,
            seconds: source.buffer?.duration ?? 0,
            rate: source.playbackRate.value,
            gain: gainOf(volume),
            sides: after.length === 2 ? after.map(gainOf) : null,
            stopped: stopped.has(source)
          }
        }),
      off() {
        AudioNode.prototype.connect = connect
        AudioBufferSourceNode.prototype.start = start
        AudioBufferSourceNode.prototype.stop = stop
      }
    }
  })

const playing = (page: Page): Promise<Playing[]> => page.evaluate(() => (window as unknown as Spied).tickSpy!.read())

const loops = async (page: Page): Promise<Playing[]> => (await playing(page)).filter((one) => one.loop)

const heard = async (page: Page, name: string): Promise<number> =>
  (await page.evaluate(() => window.pow!.debug!.sounds())).filter((one) => one === name).length

/** The acting pig's clock put at so many seconds left. */
const hurry = (page: Page, seconds: number): Promise<void> =>
  page.evaluate((left) => {
    const { pow } = window as unknown as { pow: { debug: { hurryTurn(seconds: number): void } } }
    pow.debug.hurryTurn(left)
  }, seconds)

test('the last seconds tick, a pause starts the tick over, and the run-out is one bounce', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await beginTurn(page)
  await expect.poll(() => page.evaluate(() => window.pow!.sfx!.list('S_CLOCK').length)).toBeGreaterThan(0)
  await spy(page)
  try {
    expect(await heard(page, 'S_CLOCK'), 'no tick with the whole turn left').toBe(0)
    await hurry(page, 8)
    await expect.poll(async () => (await loops(page)).length).toBe(1)
    const [tick] = await loops(page)
    expect(await heard(page, 'S_CLOCK')).toBe(1)
    // The file is S_CLOCK, 1.06 s by the bank's own length (audio/battle.ts).
    expect(tick.seconds).toBeCloseTo(1.06, 1)
    // exe: 0x490924 — pan 50, and the pan setter's law (0x43CA6F..0x43CAD6)
    // takes it off the LEFT speaker.
    const { left, right } = panGains(50)
    expect(tick.sides).not.toBeNull()
    expect(tick.sides![0]).toBeCloseTo(left, 5)
    expect(tick.sides![1]).toBeCloseTo(right, 5)
    expect(left).toBeLessThan(right)
    // exe: 0x49082D, 0x49087E — at 8 s left volume 100 and pitch 100; three
    // quarters while somebody is speaking (0x43C48E). The knobs, which an
    // earlier spec may have left down, are taken in before the curve
    // (0x43DF60..0x43DFBD).
    const knobs = await page.evaluate(() => window.pow!.volumeControl!.engine())
    const levels = [100, 75].map((volume) => loudness(mixed(volume, knobs.master, knobs.sfx)))
    expect(levels.some((level) => Math.abs(level - tick.gain) < 1e-5), `gain ${tick.gain}`).toBe(true)
    expect(tick.rate).toBe(1)

    // exe: 0x4907F5 — the pause in the player's own turn stops it…
    await tap(page, 'pause')
    await expect.poll(async () => (await loops(page)).map((one) => one.stopped)).toEqual([true])
    // …and 0x4908E8 starts a new one with play.
    await tap(page, 'pause')
    await expect.poll(async () => (await loops(page)).map((one) => one.stopped)).toEqual([true, false])
    expect(await heard(page, 'S_CLOCK')).toBe(2)

    // exe: 0x49087E..0x4908A9 — from five seconds on the same loop speeds up.
    await hurry(page, 3)
    await expect.poll(async () => (await loops(page))[1].rate).toBeGreaterThanOrEqual(1.2)
    expect(await heard(page, 'P_BOUNCE')).toBe(0)

    // exe: 0x490033..0x490049 — P_BOUNCE once, pitch 130, pan 50, and no tick.
    await expect.poll(() => heard(page, 'P_BOUNCE')).toBe(1)
    // It is written down as it is asked for; its source starts once its file,
    // wanted here for the first time, has come.
    const bouncesOf = (all: Playing[]): Playing[] => all.filter((one) => !one.loop && Math.abs(one.rate - 1.3) < 1e-5)
    await expect.poll(async () => bouncesOf(await playing(page)).length, { message: 'the bounce starts' }).toBe(1)
    const after = await playing(page)
    expect(after.filter((one) => one.loop).map((one) => one.stopped)).toEqual([true, true])
    const bounces = bouncesOf(after)
    expect(bounces).toHaveLength(1)
    expect(bounces[0].sides![0]).toBeCloseTo(left, 5)
    expect(bounces[0].sides![1]).toBeCloseTo(right, 5)
    console.log(`[clock tick] ${JSON.stringify({ tick, loops: after.filter((one) => one.loop), bounce: bounces[0] })}`)
  } finally {
    await page.evaluate(() => (window as unknown as Spied).tickSpy!.off())
  }
})
