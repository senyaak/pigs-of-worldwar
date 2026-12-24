// PHASE 002 (app) — A BLASTED PIG SMOKES, AND THE SMOKE IS ON THE CANVAS (#332).
//
// A blast leaves every pig it hurts smoking for 25 frames a 30 points
// (exe: weapons/fire/blast-throw-not-in-onhit.md, 0x477C90), and while it smokes
// one frame in sixteen lets a puff go beside it: effect 0x26, five grey particles
// that rise and swell (exe: effects/hurt-smoke.md, 0x46CC0A..0x46CD01). The word,
// the gate and the puff are pinned in unit/hurtSmoke.spec.ts and
// unit/hurtPuff.spec.ts; a debug read says what the view thinks and the canvas
// says what was laid down (docs/testing.md), so here a grenade goes off among
// pigs and the canvas is read.
//
// A grenade's thirty points give 25 frames, and a sixteenth of them puff: one pig
// alone lets none go about one blast in five ((15/16)^25). So the grenade goes off
// with the pig standing beside its neighbours, each of which smokes on its own
// roll, and the spec says which it was if none puffed.
//
// The puff lives a dozen frames, so the battle is frozen on it. Frozen, nothing
// else moves, and the same look drawn with the puffs and without them differs by
// the puffs and by nothing else. A puff is born within 64 of the body's middle
// (exe: 0x46CC63..0x46CC9E), inside the pig, whose body hides it from most looks;
// so both draws are taken with the pigs off the picture, and read over the middle
// of the square each particle is drawn on.
//
// The same grey puff, effect 0x10, is what a pig BREATHES OUT as it heaves into a
// throw on a cold map (exe: weapons/fire/throw-sounds.md, 0x473BD3 and
// 0x4755CE..0x4755E8; lib/game/heave.ts): at frame 10 of clip 19, four frames
// before the grenade leaves the hand. The last test reads that one on the canvas.
//
// It is not the only grey puff there (docs/facts/clip-sounds.md). A human's pig
// flaps twice as its turn opens, a puff of dust at the hand each time; and on a cold
// map STANDING 1, which a pig with a grenade in its hand loops, breathes one a pass.
// So the last test lets the opening play out and throws in the gap between two of
// those breaths, on the held clock.

import { existsSync } from 'node:fs'

import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { expect, test } from '../app'
import { throwArmed } from '../armedGrenade'
import { press, release, warp, weaponOut } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { noWeather } from '../puffLight'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Particle extends Spot {
  colour: Rgb
  age: number
  width: number
}

interface Debug {
  currentPig(): { x: number; z: number }
  squads(): { pigs: { name: string; x: number; z: number }[] }[]
  grenades(): unknown[]
  holding(): number | null
  hurtSmoke(): Particle[]
  pose(): { clip: number | null; elapsed: number }
  speakers(): number[]
  smoking(): { pig: number; left: number }[]
  paintHurtSmoke(live: boolean): void
  paintEffects(live: boolean): void
  paintTrails(live: boolean): void
  paintMarks(live: boolean): void
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
  give(skill: number): boolean
}

const GRENADE = 19

/** STANDING 1, which a pig with a grenade drawn stands in, pass after pass: a
 * weapon that aims gets no other idle (exe: anim/standing-arm.md § The stand,
 * 0x46F249 and 0x472139). */
const STANDING = 27
/** "Using Grenade", the throw (exe: weapons/fire/throw-sounds.md). */
const THROWING = 19
/** Where the throw heaves: event 22 at phase 1170 of 4096, in a clip of 35 frames
 * (exe: weapons/fire/throw-sounds.md, the clip's table). */
const HEAVE_FRAME = (1170 / 4096) * 35
/** Past the longest of the pigs' own lines, 5.7 s (audio/pigVoice.ts), in ms. */
const LONGEST_LINE = 8_000

/** exe: effects/hurt-smoke.md — type 0x12's colour, 0x4210, (16, 16, 16). */
const PUFF_GREY: Rgb = [16, 16, 16]

/** How far from a neighbour the pig is put: well inside the grenade's 512 core,
 * so the neighbour takes the whole thirty (lib/game/grenade.ts, `blastFalloff`),
 * and far enough that the two bodies do not overlap. */
const BESIDE = 220
/** A neighbour counts as caught when it stands this near the spot. */
const CAUGHT = 380

/** The looks at the frozen puff, world space (Y up): from each side, 300 out and
 * 120 up, and from over it. */
const SIDES: [number, number, number][] = [
  [300, 120, 0],
  [-300, 120, 0],
  [0, 120, 300],
  [0, 120, -300],
  [60, 400, 0]
]

/** How far a pixel must move for the puff to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 15
/** The age a puff is frozen at: 45, when a particle is 112 across
 * (exe: effects/hurt-smoke.md, 0x489CCB..0x489D16), wider than the body it rose in. */
const FROZEN_AGE = 45
/** Each particle's square is read on a grid this many a side, over its middle
 * half, where the soft blob is solid enough to show. */
const GRID = 5
/** Pixels of the grid that must move from the best side: a third of a grid of
 * one particle. */
const SHOWN_FLOOR = 8

/** The spot beside the most neighbours: for each other pig, the point BESIDE it
 * toward where the acting pig stands, and how many pigs stand within CAUGHT. */
const gathering = (page: Page): Promise<{ x: number; z: number; caught: number }> =>
  page.evaluate(
    ({ beside, caught }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const me = debug.currentPig()
      const others = debug
        .squads()
        .flatMap((side) => side.pigs)
        .filter((one) => Math.hypot(one.x - me.x, one.z - me.z) > 1)
      let best = { x: me.x, z: me.z, caught: 0 }
      for (const one of others) {
        const away = Math.hypot(me.x - one.x, me.z - one.z)
        const spot = { x: one.x + ((me.x - one.x) / away) * beside, z: one.z + ((me.z - one.z) / away) * beside }
        const near = others.filter((other) => Math.hypot(other.x - spot.x, other.z - spot.z) <= caught).length
        if (near > best.caught) best = { ...spot, caught: near }
      }
      return best
    },
    { beside: BESIDE, caught: CAUGHT }
  )

/** Watch in the page from now on — the puff lives a dozen frames, and polling
 * from the test would miss it — and freeze the battle on the first puff whose
 * particles have swollen past their birth. Resolves with how it went. */
const watchForAPuff = (page: Page, grey: Rgb): Promise<void> =>
  page.evaluate(({ grey, frozenAge }) => {
    const { debug, battle } = (window as unknown as { pow: Pow }).pow
    const w = window as unknown as { __puff?: Promise<string> }
    w.__puff = new Promise<string>((resolve) => {
      let smoked = false
      const deadline = performance.now() + 30_000
      const sample = (): void => {
        const puffs = debug.hurtSmoke().filter((one) => one.colour.every((c, i) => c === grey[i]))
        const smoking = debug.smoking()
        if (smoking.length > 0) smoked = true
        if (puffs.some((one) => one.age >= frozenAge)) {
          battle.pause(true)
          resolve('puff')
        } else if (smoked && smoking.length === 0 && puffs.length === 0) {
          resolve('the smoke ran out with no puff')
        } else if (performance.now() >= deadline) {
          resolve(smoked ? 'no puff in thirty seconds' : 'nobody was left smoking by the blast')
        } else {
          requestAnimationFrame(sample)
        }
      }
      requestAnimationFrame(sample)
    })
  }, { grey, frozenAge: FROZEN_AGE })

const puffOutcome = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const w = window as unknown as { __puff?: Promise<string> }
    if (!w.__puff) throw new Error('nobody is watching for a puff')
    return w.__puff
  })

/** Where the frozen puff's particles are on the canvas, from one side: a grid
 * over the middle of each one's square. */
const lookAtThePuff = (page: Page, grey: Rgb, side: [number, number, number]): Promise<{ eye: Spot; at: Spot; spots: Pixel[] }> =>
  page.evaluate(
    ({ grey, side, grid }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const shown = debug.hurtSmoke().filter((one) => one.colour.every((c, i) => c === grey[i]) && one.width > 0)
      if (shown.length === 0) throw new Error('the frozen puff has gone')
      const n = shown.length
      const at = {
        x: shown.reduce((s, one) => s + one.x, 0) / n,
        y: shown.reduce((s, one) => s + one.y, 0) / n,
        z: shown.reduce((s, one) => s + one.z, 0) / n
      }
      const eye = { x: at.x + side[0], y: at.y + side[1], z: at.z + side[2] }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): [number, number] | null => {
        const clip = through(projection, through(view, [...point, 1]))
        if (clip[3] <= 0) return null
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const spots: Pixel[] = []
      const seen = new Set<string>()
      for (const one of shown) {
        const centre = toPixel([one.x, one.y, one.z])
        const top = toPixel([one.x, one.y + one.width / 2, one.z])
        if (centre === null || top === null) continue
        // Over the middle half of the square: a quarter of its width either way.
        const reach = Math.abs(centre[1] - top[1]) / 2
        for (let row = 0; row < grid; row++) {
          for (let col = 0; col < grid; col++) {
            const x = Math.round(centre[0] + ((col / (grid - 1)) * 2 - 1) * reach)
            const y = Math.round(centre[1] + ((row / (grid - 1)) * 2 - 1) * reach)
            const key = `${x},${y}`
            if (x < 0 || y < 0 || x >= width || y >= height || seen.has(key)) continue
            seen.add(key)
            spots.push([x, y])
          }
        }
      }
      return { eye, at, spots }
    },
    { grey, side, grid: GRID }
  )

/** The same look over the same frozen world, drawn with the puffs and without,
 * with no frame between the two, and off the picture for both the pigs and the blast's
 * own effects, trail and count: a puff in front of one of them cuts it (exe:
 * effects/particle-sprite.md § What a square hides). */
const withAndWithout = (page: Page, eye: Spot, at: Spot, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.paintPigs(false)
      debug.paintEffects(false)
      debug.paintTrails(false)
      debug.paintMarks(false)
      debug.paintHurtSmoke(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintHurtSmoke(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintHurtSmoke(true)
      debug.paintMarks(true)
      debug.paintTrails(true)
      debug.paintEffects(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )

/** Whether a pixel shows the puff: the two draws differ by the puffs alone, and a puff
 * adds light and takes none (exe: effects/hurt-smoke.md, the flags 0x5A at 0x489D9D).
 * Its shade is the particle law's (unit/hurtPuff.spec.ts). */
const smoky = (lit: Rgb, bare: Rgb): boolean =>
  lit.every((c, i) => c >= bare[i]) && lit.reduce((sum, c, i) => sum + c - bare[i], 0) >= MOVED

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

const puffsUp = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.hurtSmoke().length)

/** The acting pig's clip, how many of the clip's frames it is into it, and the
 * puffs' particles by age: all of one step. */
const breathing = (page: Page): Promise<{ clip: number | null; frame: number; ages: number[] }> =>
  page.evaluate((frameSeconds) => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    const { clip, elapsed } = debug.pose()
    return { clip, frame: elapsed / frameSeconds, ages: debug.hurtSmoke().map((one) => one.age) }
  }, FRAME_SECONDS)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a pig a grenade hurts lets grey puffs go, on the canvas', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // ESTU, the first mission's map: two squads standing at their markers, so the
  // grenade has neighbours to catch (CAMP, the training ground, fields one pig).
  await openBattle(page, 'ESTU')
  const spot = await gathering(page)
  console.log(`the grenade goes off beside ${spot.caught} other pig(s)`)
  await warp(page, spot.x, spot.z, 0)
  expect(await page.evaluate((s) => (window as unknown as { pow: Pow }).pow.give(s), GRENADE)).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.holding())).toBe(GRENADE)
  await weaponOut(page)

  // The press sets it off just out of the hand (e2e/armedGrenade.ts).
  await throwArmed(page)
  await watchForAPuff(page, PUFF_GREY)
  await press(page, 'fire')
  await release(page, 'fire')
  await letClockGo(page)
  const outcome = await puffOutcome(page)
  expect(outcome, `${spot.caught + 1} pig(s) in the blast`).toBe('puff')

  let best: { look: { eye: Spot; at: Spot; spots: Pixel[] }; shown: number } | null = null
  for (const side of SIDES) {
    const look = await lookAtThePuff(page, PUFF_GREY, side)
    const shot = await withAndWithout(page, look.eye, look.at, look.spots)
    const shown = shot.lit.filter((pixel, i) => smoky(pixel, shot.bare[i])).length
    console.log(`from ${side}: ${look.spots.length} pixels over the particles, ${shown} show smoke`)
    console.log(`  lit ${JSON.stringify(shot.lit.slice(0, 4))} bare ${JSON.stringify(shot.bare.slice(0, 4))}`)
    if (best === null || shown > best.shown) best = { look, shown }
  }
  if (best === null) throw new Error('no look was taken')
  expect(best.shown, 'the puff is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)

  // The smoke runs out, the last puff goes, and with it the picture.
  await pause(page, false)
  await expect
    .poll(() => puffsUp(page), { timeout: 15_000, message: 'the puffs outlived the smoke' })
    .toBe(0)
  await pause(page, true)
  const { look } = best
  const gone = await withAndWithout(page, look.eye, look.at, look.spots)
  expect(gone.lit, 'the puffs have left the list and not the canvas').toEqual(gone.bare)
  await pause(page, false)

  expect(app.errors()).toEqual([])
})

test('R3 a pig throwing on a cold map breathes a grey puff, on the canvas', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP, the training ground: mood 0, one of the maps `[game+0x328]` is set on
  // (lib/game/sky.ts, `idleColdFor`).
  await openBattle(page, 'CAMP')
  await noWeather(page)
  expect(await page.evaluate((s) => (window as unknown as { pow: Pow }).pow.give(s), GRENADE)).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.holding())).toBe(GRENADE)
  await weaponOut(page)

  // The turn's opening clip flaps twice, a puff of the same grey dust at the second
  // hand each time (exe: anim/clip-event-sounds.md, event 56 at frames 14 and 29 of
  // clip 55's 45, 0x4749E5), so the pig is let get to its stand first.
  //
  // And it breathes the same puff as it stands, once a pass of its clip: event 26
  // at frame 32.8 of 36, whose emitter runs before the test of the fatigue the
  // sound waits for (exe: anim/clip-event-sounds.md, 0x473D5C before 0x473D67). One
  // is let come and go, and the next is most of a pass away: longer than the ten
  // frames from a press to the throw (exe: weapons/fire/may-act.md, 0x469374).
  await holdClock(page)
  await advanceUntil(page, 'the pig to stand with nothing in the air', async () => {
    const { clip, ages } = await breathing(page)
    return clip === STANDING && ages.length === 0
  })
  await advanceUntil(page, 'the breath of the standing pig', async () => (await puffsUp(page)) > 0)
  await advanceUntil(page, 'that breath to be gone', async () => (await puffsUp(page)) === 0)

  // A bare tap throws it at the pig's feet; the breath comes at frame 10 of the
  // throwing clip, four frames before the grenade leaves (anim/key-events.js).
  await press(page, 'fire')
  await release(page, 'fire')
  // The throw waits for the line the pig is saying, too (exe: speech/line-handle.md,
  // 0x46DBD6): the turn's opening one, or the press's own when the instructor has
  // stopped talking. A line ends on the sound's own time, so it is let end with the
  // pig held where it is, and no breath comes meanwhile.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.speakers().length), {
      timeout: LONGEST_LINE,
      message: 'the pig is still talking'
    })
    .toBe(0)
  await advanceUntil(page, 'the throw', async () => (await breathing(page)).clip === THROWING)
  expect(await puffsUp(page), 'nothing smokes as the throw begins').toBe(0)
  await advanceUntil(page, 'the breath of the heave', async () => (await puffsUp(page)) > 0)
  const heaved = await breathing(page)
  expect(heaved.clip, 'the clip the first puff since the press came in').toBe(THROWING)
  expect(heaved.frame, 'the puff came before the heave').toBeGreaterThanOrEqual(HEAVE_FRAME)
  expect(heaved.frame, 'the puff came after the heave').toBeLessThan(HEAVE_FRAME + 1)
  await advanceUntil(page, 'the breath to swell', async () =>
    (await breathing(page)).ages.some((age) => age >= FROZEN_AGE)
  )
  // Held while the grenade is still in the hand: no blast has hurt anybody, so
  // the grey puff on the field is the breath.
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.grenades().length)).toBe(0)

  let best: { look: { eye: Spot; at: Spot; spots: Pixel[] }; shown: number } | null = null
  for (const side of SIDES) {
    const look = await lookAtThePuff(page, PUFF_GREY, side)
    const shot = await withAndWithout(page, look.eye, look.at, look.spots)
    const shown = shot.lit.filter((pixel, i) => smoky(pixel, shot.bare[i])).length
    console.log(`from ${side}: ${look.spots.length} pixels over the particles, ${shown} show the breath`)
    if (best === null || shown > best.shown) best = { look, shown }
  }
  if (best === null) throw new Error('no look was taken')
  expect(best.shown, 'the breath is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)

  expect(app.errors()).toEqual([])
})
