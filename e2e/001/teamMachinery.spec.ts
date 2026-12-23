// PHASE 001 — SELECT TEAM BUILT IN FRONT OF THE PLAYER, read off the canvas.
//
// The motion's numbers are held tick by tick in unit/kindTwoMotion.spec.ts.
// What this spec owns is the PAINT: on every frontend tick from the screen's
// arrival to the end of its leave, each piece is looked for on the canvas at
// the place `frontend/select-team-machinery.md` (disasm repo) says the draw
// code puts it for the machinery's numbers on that tick — the art itself,
// pixel for pixel, out of FEBMP.MAD. The numbers come from the screen's
// reader; where they put each piece is written here from the note, not taken
// from the code.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { FIRST_ARMY, choose, goBack, lightBar } from '../menu'
import { tap } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { EXE_FRAME_MS } from '../view'

/** The pieces looked for. */
const PIECES = [
  'info',
  'yesno',
  'mainbar0',
  'mainbar1',
  'emblem',
  'lamp',
  'selectLeft',
  'selectRight',
  'namarm1',
  'namarm2',
  'console',
  'carriage',
  'stand',
  'rack'
] as const
type Piece = (typeof PIECES)[number]

/** One frontend tick as the canvas showed it. */
interface Sample {
  console: number
  arms: number
  group: number
  trackX: number
  trackY: number
  pig: number
  reel: number
  lamp: number
  phase: string
  ticks: number
  /** Bursts of sparks in the air. */
  sparks: number
  carriage: number
  /** Per piece: how many of its opaque pixels fell on the screen, and how
   * many of those the canvas shows exactly. */
  seen: Record<Piece, [number, number]>
}

interface Watch {
  samples: Sample[]
  stop: boolean
  failure: string | null
}

/** The FEBMP entries the pieces are looked for with. */
const ART = [
  'info1',
  'yesno01',
  'mainbar0',
  'mainbar1',
  'select',
  'namarm1',
  'namarm2',
  'counsele',
  'selcog1',
  'selcog2',
  'selcog3',
  'selcog4',
  'selcog5',
  'selcog6',
  'selec00',
  'selec01',
  'selec02',
  'selec03',
  'selec04',
  'selec05',
  'lit1',
  'lit2',
  'lit3',
  'standpc',
  'track'
]

/**
 * Start watching SELECT TEAM's canvas, a sample per frontend tick, from the
 * moment `#team` shows. Everything is computed in the page so a sample is
 * the canvas and the machinery of one and the same tick. The watch looks on
 * every frame drawn, and the clock is held while it runs: a tick is 40 ms
 * (exe: 0x48F02B) and a stepped frame less than half of one, so no tick goes by
 * without its look.
 */
async function watch(page: Page): Promise<void> {
  await page.evaluate(async (names) => {
    type Raw = { name: string; width: number; height: number; rgba: Uint8Array }
    type Machinery = Omit<Sample, 'sparks' | 'carriage' | 'seen'>
    const host = window as unknown as {
      api: { loadFrontendImages(names: string[]): Promise<{ ok: boolean; images?: Raw[]; error?: string }> }
      pow: {
        teamScreen?: { machinery(): Machinery }
        frontendParticles?: { counts(): { bursts: number } }
      }
      teamWatch?: Watch
    }
    const loaded = await host.api.loadFrontendImages(names)
    if (!loaded.ok || !loaded.images) throw new Error(`the art would not load: ${loaded.error}`)
    const art = new Map(loaded.images.map((image) => [image.name.toLowerCase(), image]))
    const sprite = (name: string): Raw => {
      const one = art.get(name)
      if (!one) throw new Error(`no ${name}`)
      return one
    }
    const track = sprite('track')
    const trackBitmap = await createImageBitmap(
      new ImageData(new Uint8ClampedArray(track.rgba), track.width, track.height)
    )

    // exe: the scalers 0x41ADB0 / 0x41ADD0, 1024×820 into 640×480, truncated.
    const scaleX = (v: number): number => Math.trunc((v * 640) / 1024)
    const scaleY = (v: number): number => Math.trunc((v * 480) / 820)

    const canvas = document.getElementById('team-screen') as HTMLCanvasElement
    const screen = document.getElementById('team') as HTMLElement
    const state: Watch = { samples: [], stop: false, failure: null }
    host.teamWatch = state
    const reference = new OffscreenCanvas(640, 480)
    const drawn = reference.getContext('2d')
    if (!drawn) throw new Error('no 2d context for the rack')

    let last = -1
    const look = (): void => {
      try {
        const reader = host.pow.teamScreen
        if (reader && screen.checkVisibility()) {
          const m = reader.machinery()
          if (m.ticks !== last) {
            last = m.ticks
            const context = canvas.getContext('2d')
            if (!context) throw new Error('the team screen has no 2d context')
            const pixels = context.getImageData(0, 0, 640, 480).data
            const seen: Partial<Record<Piece, [number, number]>> = {}
            /** Columns `x0..x1`, rows `y0..y1` of a sprite, looked for 1:1 at
             * (dx, dy) — the top left (`frontend/screen-layout-draw-code.md`). */
            const lookFor = (
              key: Piece,
              name: string,
              x0: number,
              y0: number,
              x1: number,
              y1: number,
              dx: number,
              dy: number
            ): void => {
              const s = sprite(name)
              let on = 0
              let same = 0
              for (let y = y0; y < Math.min(y1, s.height); y++) {
                const sy = dy + y - y0
                if (sy < 0 || sy >= 480) continue
                for (let x = x0; x < Math.min(x1, s.width); x++) {
                  const sx = dx + x - x0
                  if (sx < 0 || sx >= 640) continue
                  const at = (y * s.width + x) * 4
                  if (s.rgba[at + 3] !== 255) continue
                  on++
                  const there = (sy * 640 + sx) * 4
                  if (
                    pixels[there] === s.rgba[at] &&
                    pixels[there + 1] === s.rgba[at + 1] &&
                    pixels[there + 2] === s.rgba[at + 2]
                  )
                    same++
                }
              }
              seen[key] = [on, same]
            }

            const gx = scaleX(m.group)
            // exe: the console's travel `2·⌊scaleY(E)/2⌋` (0x41BF3E..0x41BF52).
            const cd = 2 * Math.trunc(scaleY(m.console) / 2)
            // exe: the selection pieces' `2·(scaleY(4·frame) + scaleY(E))`
            // (0x41EAE9..0x41EB18).
            const sd = 2 * (scaleY(4 * m.reel) + scaleY(m.console))
            // exe: the arms' `scaleY([0x512954])` (0x41CDB0).
            const ay = scaleY(m.arms)
            // exe: the pig and stand's `scaleY([0x5129DC]) − 351` (0x418D74).
            const pd = scaleY(m.pig) - 351
            // exe: the carriage's frame off the console (0x41FC97).
            const carriage = (600 + Math.trunc((12 - 2 * m.console) / 25)) % 6

            // The right-hand group, every x on `scaleX([0x512CDC])` with the
            // pass's +7 and the global 50 (0x41E7CD..0x41EACD).
            lookFor('info', 'info1', 0, 0, 170, 80, 325 + gx, 98)
            lookFor('yesno', 'yesno01', 0, 0, 256, 144, 237 + gx, 345)
            lookFor('mainbar0', 'mainbar0', 0, 0, 48, 160, 269 + gx, 130)
            // …its head's rows above the info shelf, which lies over the rest.
            lookFor('mainbar1', 'mainbar1', 0, 0, 32, 26, 615 + gx, 72)
            // The selection pieces at their row-0 literals (0x41EB25..0x41EC40).
            lookFor('emblem', `selec0${m.reel % 6}`, 0, 0, 64, 96, 298, 170 + sd)
            lookFor('lamp', `lit${Math.min(m.lamp, 2) + 1}`, 0, 0, 64, 96, 537, 202 + sd)
            lookFor('selectLeft', 'select', 0, 0, 90, 64, 362, 186 + sd)
            lookFor('selectRight', 'select', 30, 0, 176, 64, 422, 186 + sd)
            // The furniture (0x41CBE1): the arms, the console's head above its
            // skirt, the carriage.
            lookFor('namarm1', 'namarm1', 0, 0, 999, 999, 55, ay)
            lookFor('namarm2', 'namarm2', 0, 0, 999, 999, 460, ay)
            lookFor('console', 'counsele', 0, 0, 128, 290, 335, 160 + cd)
            lookFor('carriage', `selcog${carriage + 1}`, 0, 0, 48, 240, 553, 180 + cd)
            // The turntable at the remake's own place (ui/teamScreen.ts, a
            // `[CHECK — remake]`), on the pig's drop; its rows below the pig's box.
            lookFor('stand', 'standpc', 0, 90, 205, 126, 68, 318 + 90 + pd)

            // exe: the rack, ONE stretched blit of source {2, 2, 64, 480} with
            // width −64 and height −581 at (scaleX(x) + 651, 2·scaleY(y) + 742),
            // which the flush turns half round (0x41D00C..0x41D078). Stretched,
            // so it is drawn here the note's way and matched within a margin,
            // right of the carriage and below the info shelf.
            drawn.clearRect(0, 0, 640, 480)
            drawn.save()
            drawn.translate(651 + scaleX(m.trackX), 742 + 2 * scaleY(m.trackY))
            drawn.scale(-1, -1)
            drawn.drawImage(trackBitmap, 2, 2, 62, 478, 0, 0, 64, 581)
            drawn.restore()
            const want = drawn.getImageData(0, 0, 640, 480).data
            let on = 0
            let same = 0
            for (let y = 180; y < 480; y++) {
              for (let x = 602; x < 640; x++) {
                const at = (y * 640 + x) * 4
                if (want[at + 3] !== 255) continue
                on++
                if (
                  Math.abs(want[at] - pixels[at]) <= 24 &&
                  Math.abs(want[at + 1] - pixels[at + 1]) <= 24 &&
                  Math.abs(want[at + 2] - pixels[at + 2]) <= 24
                )
                  same++
              }
            }
            seen.rack = [on, same]
            const particles = host.pow.frontendParticles
            if (!particles) throw new Error('the particle list is not exposed')
            const sparks = particles.counts().bursts
            state.samples.push({ ...m, sparks, carriage, seen: seen as Record<Piece, [number, number]> })
          }
        }
      } catch (error) {
        state.failure = String(error)
        state.stop = true
      }
      if (!state.stop) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, ART)
}

/** Stop watching and hand the samples over. */
async function collect(page: Page): Promise<Sample[]> {
  const result = await page.evaluate(() => {
    const state = (window as unknown as { teamWatch?: Watch }).teamWatch
    if (!state) throw new Error('nothing was watching')
    state.stop = true
    return { samples: state.samples, failure: state.failure }
  })
  if (result.failure !== null) throw new Error(`the watch failed: ${result.failure}`)
  return result.samples
}

/** Enough of a piece on the screen to judge it by. */
const SHOWN = 100

/** Every piece found on every tick it shows, the share of its pixels the
 * canvas matches: the rest is whatever lies over it — the words over the
 * `select` frame and the console, the lamp over the frame, the plate over
 * the console, and the steam the screen before left drifting on the one
 * particle list (ui/particles/list.ts). A piece drawn a pixel off matches
 * almost nothing. */
const ENOUGH: Record<Piece, number> = {
  info: 0.9,
  yesno: 0.9,
  mainbar0: 0.9,
  mainbar1: 0.9,
  emblem: 0.9,
  lamp: 0.9,
  selectLeft: 0.75,
  selectRight: 0.55,
  namarm1: 0.9,
  namarm2: 0.9,
  console: 0.7,
  carriage: 0.85,
  stand: 0.9,
  rack: 0.9
}

/** Enough of the carriage while the sparks the rising console throws fly over
 * it (ui/particles/sparks.ts). Measured: in its place it shows 0.70 at the
 * worst, looked for one pixel aside 0.50 at the best. */
const CARRIAGE_UNDER_SPARKS = 0.6

const enough = (sample: Sample, piece: Piece): number =>
  piece === 'carriage' && sample.sparks > 0 ? CARRIAGE_UNDER_SPARKS : ENOUGH[piece]

const shows = (sample: Sample, piece: Piece): boolean => sample.seen[piece][0] >= SHOWN

/** Past the longest a screen takes to come up, its pictures read from the disk
 * meanwhile, in ms of the held clock. */
const SCREEN_UP = 20_000

test('SELECT TEAM is built in front of the player and taken apart again', async ({ app }) => {
  const { page } = app
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await lightBar(page, 'NEW GAME', 'onePlayer')
  await watch(page)
  await holdClock(page)
  await tap(page, 'menuSelect')
  await advanceUntil(page, 'SELECT TEAM on the screen', () => page.locator('#team').isVisible(), SCREEN_UP)
  // Settled: the whole machine at rest, the arms the last, and a tick of it
  // looked at; then an army chosen and the screen taken apart to the name entry.
  await advanceUntil(
    page,
    'SELECT TEAM at rest',
    () =>
      page.evaluate(() => {
        const { pow } = window as unknown as { pow: { teamScreen?: { flipping(): boolean } } }
        if (!pow.teamScreen) throw new Error('SELECT TEAM is not up')
        return !pow.teamScreen.flipping()
      }),
    SCREEN_UP
  )
  await advance(page, EXE_FRAME_MS)
  await lightBar(page, FIRST_ARMY, 'teamScreen')
  await tap(page, 'menuSelect')
  await advanceUntil(page, 'the name entry on the screen', () => page.locator('#name').isVisible(), SCREEN_UP)
  const samples = await collect(page)
  await letClockGo(page)

  const arriving = samples.filter((s) => s.phase === 'arriving' || s.phase === 'here')
  const leaving = samples.filter((s) => s.phase === 'leaving')
  expect(arriving.length, 'ticks watched coming in').toBeGreaterThan(30)
  expect(leaving.length, 'ticks watched leaving').toBeGreaterThan(60)

  // The worst share each piece reached, for a reader of the log.
  for (const piece of PIECES) {
    const shares = samples.filter((s) => shows(s, piece)).map((s) => s.seen[piece][1] / s.seen[piece][0])
    console.log(`${piece}: ${shares.length} ticks shown, worst ${Math.min(...shares).toFixed(3)}`)
  }

  // THE PAINT, on every tick: each piece where the note's arithmetic puts it.
  for (const sample of samples) {
    for (const piece of PIECES) {
      const share = enough(sample, piece)
      const [on, same] = sample.seen[piece]
      if (on < SHOWN) continue
      expect(same / on, `${piece} on tick ${sample.ticks} (${sample.phase})`).toBeGreaterThanOrEqual(share)
    }
  }

  // R1 — the rack swings in, and nothing waits on it: while either of its
  // numbers is off home the console has not stirred from 546 (0x4241D8).
  const rackMoving = arriving.filter((s) => s.trackX !== 0 || s.trackY !== 0)
  expect(rackMoving.some((s) => shows(s, 'rack')), 'the rack seen on its way in').toBe(true)
  for (const s of rackMoving) expect(s.console, `tick ${s.ticks}`).toBe(546)

  // R2 — the shelf, the box and the pipes seen sliding in from the right.
  const groupMoving = arriving.filter((s) => s.group > 0)
  expect(groupMoving.some((s) => shows(s, 'info') && shows(s, 'mainbar0')), 'the group seen sliding in').toBe(true)

  // R3 — the console seen rising, its cog turning: more than one `selcog`
  // painted on the way up (0x41FC97).
  const rising = arriving.filter((s) => s.console > 0 && s.console < 546)
  expect(rising.some((s) => shows(s, 'console')), 'the console seen rising').toBe(true)
  const cogs = new Set(rising.filter((s) => shows(s, 'carriage')).map((s) => s.carriage))
  expect(cogs.size, 'carriage pictures seen while rising').toBeGreaterThan(1)

  // R4 — the plate, lamp and frame seen on twice the console's travel.
  expect(
    rising.some((s) => shows(s, 'emblem') && s.console !== 0),
    'the selection pieces seen rising with the console'
  ).toBe(true)

  // R5 — the arms seen drifting down from above.
  expect(arriving.some((s) => s.arms < 0 && shows(s, 'namarm1')), 'the arms seen drifting down').toBe(true)

  // R6 — the pig's turntable seen popping up, and on the leave the rest wait
  // for it: nothing but the console moves until the pig reaches 2000
  // (0x4257D1..0x4257E7).
  expect(arriving.some((s) => s.pig > 600 && shows(s, 'stand')), 'the turntable seen popping up').toBe(true)
  expect(leaving.some((s) => s.pig > 600 && s.pig < 2000 && shows(s, 'stand')), 'the turntable seen sinking').toBe(true)
  for (const s of leaving.filter((one) => one.pig < 2000)) {
    expect([s.arms, s.group, s.trackX, s.trackY], `tick ${s.ticks}`).toEqual([0, 0, 0, 0])
  }
  expect(
    leaving.some((s) => s.arms < 0 && s.group > 0 && shows(s, 'info')),
    'the shelf seen sliding off after the pig'
  ).toBe(true)

  // At rest, the literals: every piece at the note's own numbers.
  const rest = arriving[arriving.length - 1]
  expect([rest.console, rest.arms, rest.group, rest.trackX, rest.trackY, rest.pig]).toEqual([0, 0, 0, 0, 0, 600])
  for (const piece of PIECES) expect(shows(rest, piece), `${piece} at rest`).toBe(true)
  expect(rest.carriage, 'selcog1 at rest').toBe(0)

  await goBack(page, 'nameScreen')
  await expect(page.locator('#team')).toBeVisible()
  expect(app.errors()).toEqual([])
})
