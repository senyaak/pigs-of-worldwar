// PHASE 002 (app) — A PIG THAT USED 51 SUICIDE IS OFF THE PICTURE, and the
// picture goes on without it (#995).
//
// `[exe]` `weapons/suicide.md` § State 8 (the disasm repo): the arm zeroes its
// own pig's health, sets its state to 8, REMOVED, and stops it being drawn
// (0x47CBD7, 0x47CBDE, 0x47CBE4), and only then makes the blast and puts the
// camera on it in mode 2 (0x47CC3D, 0x47CC67). The rules are pinned headless
// (unit/suicideRemoved.spec.ts); this is what the player sees: no body from the
// blast's first picture on and no boots after it, and the blast's camera and
// the pig it throws still moving with nobody left to act.
//
// A PAINT check (docs/testing.md): the pixels where the pig stood, through one
// lens of the spec's own, against that place with the pig and without it.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { debugState, tap, warp } from '../controller'
import { openBattle } from '../load'
import { PIG_AT, PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

type Rgb = [number, number, number]
interface Vector {
  x: number
  y: number
  z: number
}

interface SuicideDebug {
  view(): string
  hud(): { pig: string }
  faces(): { id: number; name: string }[]
  nodeAt(id: number): Vector | null
  remains(): number
  standPig(id: number, x: number, z: number): void
  lensFrom(eye: Vector, at: Vector): { width: number; height: number }
  pixelsFrom(eye: Vector, at: Vector, spots: readonly (readonly [number, number])[]): Rgb[]
  paintActing(live: boolean): void
}
interface Pow {
  give(skill: number): boolean
  debug: SuicideDebug
}

/** The spec's own lens on the place: where from, where to, and which pixels. */
interface Place {
  eye: Vector
  at: Vector
  spots: [number, number][]
}

/** The place the acting pig stands, seen from its side at the height of its
 * middle, so that what is behind it is far away and not the ground under it —
 * and what is there with the pig drawn and without. */
const place = (page: Page, id: number): Promise<{ place: Place; shown: Rgb[]; hidden: Rgb[] }> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    const node = debug.nodeAt(id)
    if (node === null) throw new Error('the acting pig is not drawn')
    // World space is the game's with y and z negated.
    const at = { x: node.x, y: -node.y, z: -node.z }
    const eye = { x: at.x, y: at.y, z: at.z + 700 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.floor(height * 0.03)
    const spots: [number, number][] = []
    // From under its feet to as high above its head as a pig again: a mark that
    // hung there would be in the lens too.
    for (let across = -4; across <= 4; across++) {
      for (let down = -14; down <= 4; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(true)
    return { place: { eye, at, spots }, shown, hidden }
  }, id)

/** What the pictures from the blast's first to its camera's last showed. */
interface Watched {
  frames: number
  /** Pictures with the suicider's body on the scene. */
  bodies: number
  boots: number
  /** How far the thrown pig's drawn body got from where it stood. */
  thrown: number
  /** The place it stood, at the last look with the blast's view still up. */
  after: Rgb[]
  /** The view that came after the blast's. */
  next: string
}

/** Watched in the page on every picture from the press view on. */
const watchBlast = (page: Page, ids: { ours: number; other: number }, at: Place): Promise<Watched> =>
  page.evaluate(
    ({ ours, other, at }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const apart = (a: Vector, b: Vector): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
      const stand = (): Vector => {
        const node = debug.nodeAt(other)
        if (node === null) throw new Error('the pig to throw is not drawn')
        return node
      }
      const stood = stand()
      return new Promise<Watched>((resolve, reject) => {
        const seen: Watched = { frames: 0, bodies: 0, boots: 0, thrown: 0, after: [], next: '' }
        const look = (): void => {
          const view = debug.view()
          if (view === 'blast') {
            seen.frames++
            if (debug.nodeAt(ours) !== null) seen.bodies++
            seen.boots = Math.max(seen.boots, debug.remains())
            seen.thrown = Math.max(seen.thrown, apart(stand(), stood))
            // A drawing of its own each time, so not on every picture.
            if (seen.frames % 10 === 0) seen.after = debug.pixelsFrom(at.eye, at.at, at.spots)
          } else if (seen.frames > 0) {
            seen.next = view
            resolve(seen)
            return
          } else if (view !== 'press') {
            reject(new Error(`the view went from the press to ${view}, not to the blast`))
            return
          }
          requestAnimationFrame(look)
        }
        look()
      })
    },
    { ...ids, at }
  )

/** The spot the pig goes off on, back from its marker along the strip. The crate row
 * is a stride in front of the marker, inside the blast, and a crate brought under a
 * point goes up in one of its own (exe: objects/pickup-damage.md, 0x464801), the
 * row crate after crate: those would hurt the dummy again, under the twenty points,
 * and what is looked at here is the one blast. */
const OFF_AT = { x: PIG_AT.x - 3000, z: PIG_AT.z }

/** How far apart two pixels are, over the three channels. */
const off = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
/** …and how far for them to be two things drawn, and not one. */
const ANOTHER = 100

test('R1, R3 the suicider is off the canvas from its blast on, and the blast camera and the thrown pig go on', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await warp(page, OFF_AT.x, OFF_AT.z, (await debugState(page)).heading)
  // One dummy at the edge of the blast: thrown, and left with more than the
  // twenty points under which the turn's end would go to look at it.
  const ids = await page.evaluate((at) => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    const name = debug.hud().pig
    const ours = debug.faces().find((one) => one.name === name)
    const other = debug.faces().find((one) => one.name !== name)
    if (ours === undefined || other === undefined) throw new Error('the two pigs are not drawn')
    debug.standPig(other.id, at.x + 1700, at.z)
    return { ours: ours.id, other: other.id }
  }, OFF_AT)
  // The drawn pig is there from the next picture on.
  await expect
    .poll(() => page.evaluate((id) => (window as unknown as { pow: Pow }).pow.debug.nodeAt(id)?.x, ids.ours), {
      message: 'the pig drawn on its spot'
    })
    .toBeCloseTo(OFF_AT.x, 0)
  expect(await page.evaluate((skill) => (window as unknown as { pow: Pow }).pow.give(skill), SKILL.SUICIDE)).toBe(true)
  const before = await place(page, ids.ours)
  await page.screenshot({ path: test.info().outputPath('suicide-before.png') })
  // The pig is what those pixels show.
  const its = before.shown.flatMap((pixel, at) => (off(pixel, before.hidden[at]) > ANOTHER ? [at] : []))
  expect(its.length, 'the pig is not in the lens').toBeGreaterThan(15)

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
  const watching = watchBlast(page, ids, before.place)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.view()), { message: 'the blast' })
    .toBe('blast')
  // Pictures for `## Play` to be looked at by hand; nothing reads them.
  await page.screenshot({ path: test.info().outputPath('suicide-blast.png') })
  await expect
    .poll(() => page.evaluate((id) => (window as unknown as { pow: Pow }).pow.debug.nodeAt(id), ids.ours), { message: 'no body' })
    .toBeNull()
  await page.screenshot({ path: test.info().outputPath('suicide-gone.png') })
  const seen = await watching

  // exe: 0x47CBE4 — not drawn, before the blast is made: not in one picture.
  expect(seen.frames).toBeGreaterThan(10)
  expect(seen.bodies, 'pictures with its body in them').toBe(0)
  // exe: weapons/suicide.md § State 8 — no death dispatcher, so no boots.
  expect(seen.boots).toBe(0)
  // …and on the canvas what stood behind it is seen where it stood.
  // The clouds behind have moved on, so each pixel is asked which of the two
  // looks it is far nearer to.
  const left = its.filter((at) => 2 * off(seen.after[at], before.hidden[at]) > off(seen.after[at], before.shown[at]))
  expect(left.length / its.length, 'something is still drawn where it stood').toBeLessThan(0.05)
  // exe: scanner/acting-pig-mark.md, 0x44E290..0x44E5E5 — no mark hangs over the
  // pig on turn: above it is the sky alone, and nothing yellow.
  const top = Math.min(...its.map((at) => before.place.spots[at][1]))
  const above = before.hidden.filter((_, at) => before.place.spots[at][1] < top)
  expect(above.length, 'nothing above the pig is in the lens').toBeGreaterThan(20)
  expect(above.filter(([red, , blue]) => red - blue > 40), 'a mark hangs over the pig on turn').toEqual([])
  // exe: weapons/fire/follow-camera.md — mode 2 has the camera, for the pig that
  // was thrown; and that pig is drawn where it flies, with the acting pig off
  // the scene.
  expect(seen.thrown, 'the thrown pig is drawn where it stood').toBeGreaterThan(100)
  // exe: weapons/suicide.md § State 8 — no dying to watch (0x497709, 0x4977FC):
  // the view goes from the blast's to the end of the battle, its side being
  // out, never to a cut to the body.
  expect(seen.next).not.toBe('cut')
  await page.screenshot({ path: test.info().outputPath('suicide-after.png') })
  expect(app.errors()).toEqual([])
})
