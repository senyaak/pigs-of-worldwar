// PHASE 002 (app) — A MAD PIG'S STEAM IS RED LIGHT ON THE CANVAS AND ITS FART
// GREEN (#682).
//
// `effects/coloured-puffs.md` § The particle, in the disasm repo: every particle
// is ADDED to the picture (flags 0x5A, 0x489D9D), so it lightens and never
// darkens, and a channel its colour has none of is left alone. When a puff goes,
// where and which way is unit/colouredPuffs.spec.ts, and off the real skeleton
// e2e/002/madness.spec.ts; a debug read says what the view thinks and the canvas
// says what was laid down (docs/testing.md), so this reads pixels.
//
// Each particle wears `ptp1` under its own colour (#910; exe: effects/coloured-puffs.md
// § The particle, 0x486EAF): the frozen puffs are held to the sprite itself
// (e2e/puffLight.ts).
//
// The battle is frozen with the puff up. Frozen, nothing else moves, and the same
// look drawn with the puffs and without them differs by the puffs and by nothing
// else. Both draws are taken with the pigs off the picture: a fart of a pig facing
// along z goes forward, through its body.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, puffArt, shareOffTheArt } from '../puffLight'
import type { Spot } from '../puffLight'
import { DetailLevel } from '../../src/lib/game/detailLevel'

// The largest Display Mode: a puff's edge is in pixels, so at 640x480 the ears'
// steam is wide enough to lie over the snort, and adds its own blue to it.
test.use({ launch: { adaptor: 0, mode: { width: 1024, height: 768 }, detail: DetailLevel.High } })

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

/** exe: effects/coloured-puffs.md § The particle — 0x3C03, 0x3C00 and 0x01E0, five bits a
 * channel; and the age step (0x48ACB6, 0x486E9C). */
const PUFFS: { name: string; colour: Rgb; growsTo: number; waitFor: number }[] = [
  // The ears' steam: both ears lay five a frame, so some forty are up in a few.
  { name: 'the ears steam red', colour: [15, 0, 3], growsTo: 237.5, waitFor: 40 },
  // One snort is five particles, and one fart: frozen once four have been laid.
  { name: 'the snort is red', colour: [15, 0, 0], growsTo: 225, waitFor: 4 },
  { name: 'the fart is green', colour: [0, 15, 0], growsTo: 225, waitFor: 4 }
]

/** The particles looked at are this old or younger, when each is at least a third
 * as bright as it ever is. */
const FRESH = 60
/** Nine pixels are read a particle, its middle and eight this share of its width
 * away: where `ptp1` is 115 of 255 or more, and 173 is the most it has. */
const REACH = 1 / 6
/** How much the puff's strongest channel must rise for a pixel to count as lit, of
 * 255. exe: effects/coloured-puffs.md § The particle — 15·8·(100 − 60)/256 is 18 at
 * the age of 60, and `ptp1`'s dimmest texel there, 115 of 255, gives 8 of it. */
const LIT = 8
/** What reading a canvas back may be out by, one level of 255. */
const ROUNDING = 1
/** exe: 0x486E9C — the type's brightness. */
const BRIGHTNESS = 8
/** Every pixel is read where the puffs should add this much to a channel. */
const LEAST = 12
/** A channel may be off by this many of 255, each of the ears' many particles rounded
 * to a byte by the card, and this share of them by more: a tree may stand over a few. */
const WITHIN = 8
const SHARE = 0.05
/** What share of the pixels must show it: a tree may stand over a few. */
const LIT_SHARE = 0.8

/** What the frozen look came to. */
interface Look {
  /** Every coloured puff up, and where they were looked at from. */
  all: (Spot & { colour: Rgb; age: number; width: number })[]
  eye: Spot
  at: Spot
  puffs: { age: number; width: number }[]
  height: number
  lit: Rgb[]
  bare: Rgb[]
  /** Whether a puff of another colour is over the pixel. */
  shared: boolean[]
}

/** Madden the acting pig — the touch and the canister's end, staged
 * (`pow.debug.madden`) — freeze the battle once so many fresh particles of this
 * colour are up, and read the same pixels with the puffs and without. It is left frozen,
 * without the pointer over the pig: from up there it stands before a fart. */
const lookAtThePuff = (page: Page, colour: Rgb, waitFor: number): Promise<Look> =>
  page.evaluate(
    ({ colour, waitFor, freshAge, reach }) =>
      new Promise<Look>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const me = debug.currentPig()
        const ids = debug.faces().map((one) => one.id)
        const near = (id: number): number => {
          const node = debug.nodeAt(id)
          return node ? Math.hypot(node.x - me.x, node.z - me.z) : Infinity
        }
        const pig = ids.reduce((best, id) => (near(id) < near(best) ? id : best), ids[0])
        debug.madden(pig)
        const ofColour = () => debug.colouredPuffs().filter((one) => one.colour.every((c, i) => c === colour[i]))
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          const puffs = ofColour().filter((one) => one.age <= freshAge)
          if (puffs.length < waitFor) {
            if (performance.now() >= deadline) {
              reject(new Error(`${puffs.length} fresh particles of ${colour} up after 20 s`))
              return
            }
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          const frozen = ofColour()
          const fresh = frozen.filter((one) => one.age <= freshAge)
          const mean = (of: (one: (typeof fresh)[number]) => number): number =>
            fresh.reduce((sum, one) => sum + of(one), 0) / fresh.length
          const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
          // Down on it, so the ground behind is one floor and nothing stands between.
          const eye = { x: at.x, y: at.y + 900, z: at.z + 450 }
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const spots: [number, number][] = []
          for (const one of fresh) {
            for (const dx of [-reach, 0, reach]) {
              for (const dz of [-reach, 0, reach]) {
                const point = [one.x + dx * one.width, one.y, one.z + dz * one.width, 1]
                const clip = through(projection, through(view, point))
                const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
                const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
                if (clip[3] > 0 && x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
              }
            }
          }
          const others = debug
            .colouredPuffs()
            .filter((one) => one.colour.some((c, i) => c !== colour[i]))
            .map((one) => {
              const clip = through(projection, through(view, [one.x, one.y, one.z, 1]))
              return {
                x: ((clip[0] / clip[3] + 1) / 2) * width,
                y: ((1 - clip[1] / clip[3]) / 2) * height,
                // Two pixels more, for the square is cut to whole ones.
                reach: ((one.width / 2) * projection[5] * height) / 2 / clip[3] + 2
              }
            })
          const shared = spots.map(([x, y]) =>
            others.some((one) => Math.abs(x - one.x) <= one.reach && Math.abs(y - one.y) <= one.reach)
          )
          debug.paintPointer(false)
          debug.paintPigs(false)
          debug.paintHurtSmoke(false)
          debug.paintColouredPuffs(true)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintColouredPuffs(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintColouredPuffs(true)
          debug.paintHurtSmoke(true)
          debug.paintPigs(true)
          resolve({ all: debug.colouredPuffs(), eye, at, puffs: frozen.map(({ age, width: wide }) => ({ age, width: wide })), height, lit, bare, shared })
        }
        requestAnimationFrame(sample)
      }),
    { colour, waitFor, freshAge: FRESH, reach: REACH }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

for (const { name, colour, growsTo, waitFor } of PUFFS) {
  test(`R1 R2 R3 ${name}: light added to the canvas, and nothing darkened`, async ({ app }) => {
    test.setTimeout(60_000)
    const { page } = app
    // A green field: dark enough that added light has room to show.
    await openBattle(page, 'LIBERATE')
    const look = await lookAtThePuff(page, colour, waitFor)
    for (const one of look.puffs) {
      // exe: effects/coloured-puffs.md § The particle, 0x489CCB..0x489D16 — 12.5 of
      // edge per 5 of age at 640x480, 480 over the screen's height of it here.
      expect(one.width).toBeCloseTo((2.5 * one.age * 480) / look.height, 6)
      expect(one.width).toBeLessThanOrEqual(growsTo)
    }
    // Without the pigs: a fart of one facing along z goes through its body.
    await page.evaluate(() => {
      const { debug } = window.pow!
      debug!.paintPigs(false)
      debug!.paintPointer(false)
    })
    await picture(page, look.eye, look.at, `${name}.png`)
    const art = puffArt(1)
    const worn = await shareOffTheArt(
      page,
      'paintColouredPuffs',
      look.all.map((one) => ({ ...one, colour: drawnColour(one.colour, BRIGHTNESS, one.age), art })),
      look,
      { step: 1, least: LEAST, within: WITHIN }
    )
    console.log(`${name}, its sprite: ${worn.said}`)
    expect(worn.share, `the puffs are not ptp1: ${worn.said}`).toBeLessThanOrEqual(SHARE)
    await page.evaluate(() => window.pow!.battle!.pause(false))
    const strongest = colour.indexOf(Math.max(...colour))
    const rises = look.lit.map((pixel, i) => pixel.map((channel, c) => channel - look.bare[i][c]))
    const lit = rises.filter((rise) => rise[strongest] >= LIT).length
    console.log(
      `${name}: ${look.puffs.length} particles, ${lit} of ${rises.length} pixels lit, ${look.shared.filter((one) => one).length} shared; bare ${look.bare[4]}, lit ${look.lit[4]}`
    )
    expect(rises.length, 'the particles are in the picture').toBeGreaterThanOrEqual(waitFor * 9 * LIT_SHARE)
    expect(lit, `pixels the puff lights: ${JSON.stringify(rises)}`).toBeGreaterThanOrEqual(LIT_SHARE * rises.length)
    // exe: 0x489D9D, flags 0x5A — dest + src: no channel falls, and one the colour
    // has nothing in stays what it was. The ears' steam over a fart adds its own red:
    // such a pixel is held by `shareOffTheArt` above, which counts every puff.
    rises.forEach((rise, i) => {
      rise.forEach((by, channel) => {
        expect(by, `channel ${channel} fell: ${rise}`).toBeGreaterThanOrEqual(-ROUNDING)
        if (colour[channel] === 0 && !look.shared[i]) expect(by, `channel ${channel} rose: ${rise}`).toBeLessThanOrEqual(ROUNDING)
      })
    })
  })
}
