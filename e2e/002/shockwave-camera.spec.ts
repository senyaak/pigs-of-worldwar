// PHASE 002 (app) — 56 SHOCKWAVE'S CAMERA, on the canvas.
//
// `[exe]` `weapons/fire/shockwave-camera.md` (the disasm repo): at the end of
// its clip SHOCKWAVE asks for camera mode 2 (0x47CD26) from where the press
// view left the camera and hands it nothing, so the pig that used it stays the
// view's subject, and the picture holds on it while the others fly. The
// handler, both openings, the three seconds, the way back and the long reach
// are pinned headless (unit/shockwaveCamera.spec.ts); this is what the player
// sees at the handover and while a thrown pig is in the air.
//
// A PAINT check (docs/testing.md): the pixels in the middle of the canvas
// differ with the acting pig's model drawn and with it taken off, through the
// live lens. On the proving ground, whose dummies stand to be thrown.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap } from '../controller'
import { openBattle } from '../load'
import { PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'

const SHOCKWAVE = 56

type Rgb = [number, number, number]
interface Vector {
  x: number
  y: number
  z: number
}

interface ShockwaveDebug {
  view(): string
  camera(): Vector
  facing(): Vector
  faces(): { id: number }[]
  nodeAt(id: number): Vector | null
  currentPig(): { x: number; z: number }
  standPig(id: number, x: number, z: number): void
  lensFrom(eye: Vector, at: Vector): { width: number; height: number }
  pixelsFrom(eye: Vector, at: Vector, spots: readonly (readonly [number, number])[]): Rgb[]
  paintActing(live: boolean): void
}
interface Pow {
  give(skill: number): boolean
  debug: ShockwaveDebug
}

interface Lens {
  at: Vector
  facing: Vector
}

/** Stand one of the other pigs in the burst's reach, in front of the acting
 * one, and answer its id. */
const standOne = (page: Page): Promise<number> =>
  page.evaluate(
    (at) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const pig = debug.currentPig()
      const other = debug.faces().find(({ id }) => {
        const node = debug.nodeAt(id)
        return node !== null && Math.hypot(node.x - pig.x, node.z - pig.z) > 100
      })
      if (other === undefined) throw new Error('nobody to throw')
      debug.standPig(other.id, at.x + 800, at.z)
      return other.id
    },
    { x: PIG_AT.x, z: PIG_AT.z }
  )

/**
 * Watched in the page every frame from the press view on: the last lens of the
 * press view, every view seen after it, and the lens at rest in the blast view
 * while the thrown pig is up — its drawn node `risen` or more from the height
 * it stood at. The burst shakes the lens first (`SHAKE_REACH`,
 * three/chase.ts), so rest is two frames running with the lens in one place. A
 * view that is neither, or a pig down again before that, ends it at once.
 */
const watchThrow = (page: Page, thrown: number, risen: number): Promise<{ pressed: Lens; views: string[]; rested: Lens }> =>
  page.evaluate(
    ({ thrown, risen }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const lens = (): Lens => {
        const at = debug.camera()
        const facing = debug.facing()
        return { at: { x: at.x, y: at.y, z: at.z }, facing: { x: facing.x, y: facing.y, z: facing.z } }
      }
      const height = (): number => {
        const node = debug.nodeAt(thrown)
        if (node === null) throw new Error('the thrown pig is not drawn')
        return node.y
      }
      const stood = height()
      return new Promise<{ pressed: Lens; views: string[]; rested: Lens }>((resolve, reject) => {
        let pressed: Lens | null = null
        let before: Lens | null = null
        let up = false
        const views: string[] = []
        const look = (): void => {
          const view = debug.view()
          const now = lens()
          if (view === 'press') pressed = now
          else {
            if (views[views.length - 1] !== view) views.push(view)
            const high = Math.abs(height() - stood) > risen
            if (view !== 'blast' || (up && !high)) {
              const why = view === 'blast' ? 'the thrown pig came down with the lens still moving' : `the view is ${view}`
              reject(new Error(why))
              return
            }
            up = high
            const still = before !== null && before.at.x === now.at.x && before.at.y === now.at.y && before.at.z === now.at.z
            if (pressed !== null && still && up) {
              resolve({ pressed, views, rested: now })
              return
            }
          }
          before = now
          requestAnimationFrame(look)
        }
        look()
      })
    },
    { thrown, risen }
  )

/** A grid round the middle of the live picture, with the acting pig drawn and
 * without. */
const middle = (page: Page): Promise<{ shown: Rgb[]; hidden: Rgb[] }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.01))
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let down = -2; down <= 2; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(true)
    return { shown, hidden }
  })

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

const apart = (a: Vector, b: Vector): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const degrees = (a: Vector, b: Vector): number =>
  (Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) * 180) / Math.PI

test('R1 SHOCKWAVE holds the press view on the pig that used it while the pig it throws flies', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  const thrown = await standOne(page)
  expect(await page.evaluate((skill) => (window as unknown as { pow: Pow }).pow.give(skill), SHOCKWAVE)).toBe(true)

  // The press does nothing while the skill is still being got out, so it is a
  // press until the press view has the camera.
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.view())
      },
      { message: 'the press view to take the camera' }
    )
    .toBe('press')

  const seen = await watchThrow(page, thrown, 500)
  // A picture for `## Play` to be looked at by hand; nothing reads it.
  await page.screenshot({ path: test.info().outputPath('shockwave-camera.png') })
  const { shown, hidden } = await middle(page)

  // exe: weapons/fire/shockwave-camera.md § The arm hands the camera nothing
  // new — straight from the press view into mode 2, no other view between — and
  // § Step 6 — the user is the pig followed for three seconds (0x4A0360), inside
  // every distance that would move the camera. So, the burst's shake over, the
  // lens is where the press view left it, within that view's own 20 of rest
  // (0x4A0C68), and looks the same way, whoever flies…
  expect(seen.views).toEqual(['blast'])
  expect(apart(seen.pressed.at, seen.rested.at), 'the lens left the press view’s place').toBeLessThan(20)
  expect(degrees(seen.pressed.facing, seen.rested.facing), 'the lens turned off the user').toBeLessThan(1)
  // …with the pig that used it in the middle of the picture.
  expect(differing(shown, hidden), 'the user is not in the middle of the canvas').toBeGreaterThan(0.5)
})
