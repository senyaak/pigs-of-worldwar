// PHASE 002 (app) — water HURTS, and a turn ends with a beat and a swim out.
//
// Play: "нет урона в воде — должен быть для всех кроме определённых классов", and
// "когда кончается ход — управление отключается и все кто в воде плывут к берегу
// ближайшим путём… конец хода наступает мгновенно — там хотя бы секунду надо
// задержки между ходами."
//
// Both are decoded — the ramp in the tail of the pig's own ground update
// (`lib/game/drowning.ts`) and the beat in the exe's mode 13, the wait for
// everything to stop (`lib/game/walkAway.ts`) — and NEITHER can be seen from a
// pure spec: the verdict "this point is water" comes off the map's own art through the scene's
// terrain query, and the beat is a phase of the running battle.
//
// The damage is deliberately invisible in the game itself (the exe's floating
// number is gated above 0x7f and water's cap is 0x40), so the health the
// dashboard carries is the only thing that reports it — which is what this reads.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { beginTurn, debugState, hud, press, release, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { parsePmg } from '../../src/lib/formats/pmg'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { TRAINING_FLOOR } from '../../src/lib/game/health'
import { WALK_AWAY_QUIET } from '../../src/lib/game/walkAway'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

/**
 * End the turn as a player must — SKIP TURN in hand, then FIRE — and LEAVE THE
 * BEAT RUNNING.
 *
 * `skipTurn` in `e2e/controller.ts` cuts it short, because most specs end a turn
 * to get somewhere rather than to watch the handover. This spec IS the handover,
 * so it drives the same keys itself.
 */
const endTurn = async (page: Page): Promise<void> => {
  await tap(page, 'endTurn')
  await weaponOut(page)
  await press(page, 'fire')
  await release(page, 'fire')
}

/**
 * End the turn of a pig standing in the WATER, which a player cannot: its
 * SKIP TURN is a press like any other, and `Pig::MayAct` refuses every press
 * while the pig's frames in water are above 0 (`weapons/fire/may-act.md`,
 * 0x467A88; lib/game/battle/firing.ts). The clock is what ends such a turn, so
 * this leaves a moment of it.
 */
const runOut = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pow = (window as unknown as { pow?: { debug?: { hurryTurn(seconds: number): void } } }).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    pow.debug.hurryTurn(0.1)
  })

/** The middle of CAMP's pond, and a dry spot well away from it — both off the
 * map's own water flags, the same way `sink.spec.ts` finds them. */
const camp = (): { wet: { x: number; z: number }; dry: { x: number; z: number } } => {
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
  const wet: { x: number; z: number }[] = []
  for (let x = -16000; x < 16000; x += 128) {
    for (let z = -16000; z < 16000; z += 128) {
      if (query.isWater(x, z)) wet.push({ x, z })
    }
  }
  if (wet.length === 0) throw new Error('CAMP has no water — the map is not what this spec thinks')
  const mid = {
    x: wet.reduce((sum, one) => sum + one.x, 0) / wet.length,
    z: wet.reduce((sum, one) => sum + one.z, 0) / wet.length
  }
  const middle = wet.reduce((best, one) =>
    Math.hypot(one.x - mid.x, one.z - mid.z) < Math.hypot(best.x - mid.x, best.z - mid.z) ? one : best
  )
  // Dry, walkable, and a good way from the water so the beat has nobody to wait
  // for.
  let dry: { x: number; z: number } | null = null
  for (let x = -8000; x <= 8000 && dry === null; x += 256) {
    for (let z = -8000; z <= 8000; z += 256) {
      if (query.isWater(x, z) || !query.walkable(x, z)) continue
      if (Math.hypot(x - middle.x, z - middle.z) < 4000) continue
      dry = { x, z }
      break
    }
  }
  if (dry === null) throw new Error('CAMP has no dry ground away from its pond')
  return { wet: middle, dry }
}

/**
 * How long mode 13's wait at the turn's end lasts, in seconds — watched IN THE
 * PAGE from before it starts to after it ends.
 *
 * Polling from the test cannot do this: `expect.poll` backs off to a sample a
 * second and the beat is fifteen frames, 0.6 s, long.
 */
const beatSeconds = (page: Page, ms = 30_000): Promise<number> =>
  page.evaluate((limit) => {
    const pow = (
      window as unknown as { pow?: { debug?: { walkAway(): { swimming: number } | null } } }
    ).pow
    if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
    return new Promise<number>((resolve, reject) => {
      let began: number | null = null
      const deadline = performance.now() + limit
      const sample = (): void => {
        const running = pow.debug!.walkAway() !== null
        if (running && began === null) began = performance.now()
        if (!running && began !== null) {
          resolve((performance.now() - began) / 1000)
          return
        }
        if (performance.now() >= deadline) {
          reject(new Error(began === null ? 'the beat never started' : 'the beat never ended'))
          return
        }
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  }, ms)

test('standing in it costs health, and the training ground still will not kill', async ({ app }) => {
  const { page } = app
  const at = camp()
  await openBattle(page)
  await warp(page, at.wet.x, at.wet.z, 0)
  await beginTurn(page)
  expect((await hud(page)).swimming, 'the warp put it in the water').toBe(true)
  await holdClock(page)

  const started = (await hud(page)).health
  expect(started).toBeGreaterThan(10)
  // The bite RAMPS — it is the frame counter itself, in 128ths — so the first
  // points go slowly and then it bites half a point a frame. Doubled here,
  // because this is the pig whose turn it is.
  await advanceUntil(page, 'more than five points gone', async () => (await hud(page)).health < started - 5, 15_000)

  // …and then it stops at ONE POINT, whatever else the water does: CAMP is the
  // training ground and its floor is the exe's own (0x467c85).
  const turn = (await hud(page)).turn
  await advanceUntil(page, 'the floor', async () => (await hud(page)).health === TRAINING_FLOOR, 30_000)
  await advance(page, 1000)
  expect((await hud(page)).health, 'the floor holds').toBe(TRAINING_FLOOR)
  await letClockGo(page)

  // …and it costs the turn. Water is no blow, so nothing else ends it here:
  // exe: `damage/training-floor.md`, 0x467c76 — at the floor the turn is handed
  // on whatever the cause. CAMP fields one pig, so the next turn is its own.
  await expect.poll(async () => (await hud(page)).turn, { timeout: 30_000 }).toBeGreaterThan(turn)
  expect((await hud(page)).swimming, 'the end of the turn swam it ashore').toBe(false)

  expect(app.errors()).toEqual([])
})

test('the turn ends with a BEAT, and it swims a pig out of the water first', async ({ app }) => {
  const { page } = app
  const at = camp()
  await openBattle(page)

  // On dry land the beat is the wait and nothing else — fifteen quiet frames,
  // 0.6 s (exe: turns/aftermath.md, 0x4952BC, 0x415420).
  await warp(page, at.dry.x, at.dry.z, 0)
  await beginTurn(page)
  expect((await hud(page)).swimming, 'the dry spot is dry').toBe(false)
  const watching = beatSeconds(page)
  await endTurn(page)
  const dryBeat = await watching
  expect(dryBeat, 'a turn does not hand over on the spot').toBeGreaterThan(WALK_AWAY_QUIET * 0.75)
  expect(dryBeat, 'and it does not hang about either').toBeLessThan(WALK_AWAY_QUIET + 3)

  // In the water it holds until the pig is ashore: the exe calls
  // `Pig::MakeForShore` for the ACTING pig only while mode 13 is up, so this is
  // the one moment it happens. The turn ends on the clock: in the water SKIP
  // TURN is refused (`runOut`).
  await beginTurn(page)
  await warp(page, at.wet.x, at.wet.z, 0)
  expect((await hud(page)).swimming).toBe(true)
  const swimming = beatSeconds(page)
  await runOut(page)
  const wetBeat = await swimming
  expect(wetBeat, 'the beat waited for the swim').toBeGreaterThan(dryBeat)
  expect((await hud(page)).swimming, 'and it reached dry land').toBe(false)

  expect(app.errors()).toEqual([])
})

test('standing in the water, the skill menu does not open and FIRE does nothing', async ({ app }) => {
  const { page } = app
  const at = camp()
  await openBattle(page)
  await holdClock(page)
  const dry = (await hud(page)).health
  await warp(page, at.wet.x, at.wet.z, 0)
  expect((await hud(page)).swimming, 'the warp put it in the water').toBe(true)
  // The refusals below go by its FRAMES in the water and not by where it stands
  // (exe: `[pig+0x384]` above 0, turns/kept-turn.md, 0x468B90), and the warp has
  // counted none: until the battle's next step the menu would still open. The
  // first frame it counts is the first that costs health (exe: water/notes.md,
  // 0x470000, 0x4700E5), so the bite is what says it is counted.
  await advanceUntil(page, 'the first frame in the water', async () => (await hud(page)).health < dry)
  const turn = (await hud(page)).turn

  // exe: turns/kept-turn.md § The skill menu opens again — the opening asks
  // 0x468B90, which refuses a pig whose frames in water `[pig+0x384]` are
  // above 0 (0x492A29). The menu's key does nothing, so the walk keys still drive: an open
  // menu would have them step its cursor instead (e2e/002/battle.spec.ts).
  await tap(page, 'skills')
  const before = await debugState(page)
  await press(page, 'walkForward')
  await advance(page, 400)
  await release(page, 'walkForward')
  const after = await debugState(page)
  expect(Math.hypot(after.x - before.x, after.z - before.z), 'the menu took the walk keys').toBeGreaterThan(20)
  expect((await hud(page)).swimming, 'still in the water').toBe(true)

  // exe: weapons/fire/may-act.md, 0x467A88 — `Pig::MayAct` refuses the press
  // in the water, SKIP TURN's included (`Pig::Attack`, 0x46963A): the turn
  // does not end. The skill's draw, clip 17's 12 frames, is over first
  // (anim/audio-events.md), so it is the water that refuses. All that is
  // stepped here is under two seconds: the water takes a grunt's fifty points
  // in about three (lib/game/drowning.ts), and a pig out of health ends its
  // turn by itself.
  await tap(page, 'endTurn')
  await advance(page, 600)
  await press(page, 'fire')
  await release(page, 'fire')
  await advance(page, 600)
  const still = await hud(page)
  expect(still.swimming, 'still in the water').toBe(true)
  expect(still.turn, 'SKIP TURN ended the turn from the water').toBe(turn)
  expect(
    await page.evaluate(() => {
      const pow = (window as unknown as { pow?: { debug?: { walkAway(): unknown } } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up — window.pow.debug is missing')
      return pow.debug.walkAway()
    }),
    'the end of the turn began'
  ).toBeNull()

  expect(app.errors()).toEqual([])
})
