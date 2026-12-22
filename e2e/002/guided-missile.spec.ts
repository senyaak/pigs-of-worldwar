// PHASE 002 (app) — 16 GUIDED MISSILE, flown by the player.
//
// `[exe]` `weapons/missiles.md` (the disasm repo): the fire arm 0x47AB08
// hands the camera the missile in mode 4 (0x47ABF3), and the battle's input
// handler steers the shot parked on the pig with the walk keys, 0x40 a frame
// (0x494829 → 0x435EB0 / 0x435EF0), and blows it up on a fresh FIRE press
// (0x494839 → 0x435B90). The flight's arithmetic is pinned headless
// (unit/guided.spec.ts); this is what the player sees and does: the camera
// rides behind the missile with it in the picture, the controller's own walk
// keys turn it, and FIRE ends it.
//
// The ride AIMS AT THE MISSILE'S OWN POSITION, from either of mode 4's rows:
// the thrown branch's 1536 look-ahead is computed and thrown away in the PC
// build (`weapons/fire/weapon-in-hand-stamp.md`, 0x4A230C, 0x4A2281,
// 0x4A2311..0x4A2366) — and the tail turns that aim up by the mode's own look,
// 0xAC over its subject in mode 4 (`weapons/fire/targeting-camera.md` item 5,
// 0x49FCED; 0x4A0DC7..0x4A0E35). So it rides dead ahead and under the middle.
// Which row is unit/handRow.spec.ts.
//
// A PAINT check (docs/testing.md): the missile's body, `WE_ROCKT`
// (e2e/002/rocket-model.spec.ts), is in the picture
// the lens takes — the pixels where it projects differ with it drawn and with
// it taken off.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { press, release, tap } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'

const GUIDED_MISSILE = 16

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}
interface Missile {
  x: number
  y: number
  z: number
  vx: number
  vz: number
  pitch: number
  yaw: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface MissileDebug {
  view(): string
  firing(): string | null
  camera(): Spot
  facing(): Spot
  missile(): Missile | null
  missileDrawn(): Spot | null
  paintMissile(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

const missile = (page: Page): Promise<Missile | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: MissileDebug } }).pow.debug.missile())

/** One look through the lens as it stands, taken in a single go so nothing
 * moves under it: where the lens is against the missile, where the missile
 * lands in the picture, and the pixels there with the missile drawn and
 * without. Null when there is no missile drawn. */
interface Look {
  /** Degrees between the missile's heading and the bearing from the lens to
   * it, on the flat: 0 is dead behind. */
  behind: number
  /** How far above the missile the lens stands. */
  above: number
  /** Where the missile projects, in normalised device coordinates. */
  ndc: { x: number; y: number }
  shown: Rgb[]
  hidden: Rgb[]
}

const look = (page: Page): Promise<Look | null> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: MissileDebug } }).pow
    const flying = debug.missile()
    const drawn = debug.missileDrawn()
    if (flying === null || drawn === null || debug.view() !== 'missile') return null
    const eye = debug.camera()
    // World space is the game's with y and z negated (the root's half turn).
    const heading = Math.atan2(flying.vx, flying.vz)
    const bearing = Math.atan2(drawn.x - eye.x, -drawn.z - -eye.z)
    const behind = Math.abs((((((bearing - heading) * 180) / Math.PI) % 360) + 540) % 360 - 180)
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const lens = debug.lensFrom(eye, at)
    // Column-major, as three keeps them: clip = P · V · p.
    const mul = (m: number[], v: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * v[0] + m[4 + row] * v[1] + m[8 + row] * v[2] + m[12 + row] * v[3])
    const clip = mul(lens.projection, mul(lens.view, [drawn.x, drawn.y, drawn.z, 1]))
    const ndc = { x: clip[0] / clip[3], y: clip[1] / clip[3] }
    const px = Math.round(((ndc.x + 1) / 2) * lens.width)
    const py = Math.round(((1 - ndc.y) / 2) * lens.height)
    const spots: [number, number][] = []
    for (let across = -1; across <= 1; across++) {
      for (let down = -1; down <= 1; down++) {
        spots.push([
          Math.min(lens.width - 1, Math.max(0, px + across)),
          Math.min(lens.height - 1, Math.max(0, py + down))
        ])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintMissile(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintMissile(true)
    return { behind, above: eye.y - drawn.y, ndc, shown, hidden }
  })

/** How far under the middle the missile rides, in normalised device
 * coordinates: the tangent of mode 4's look, 0xAC of 4096ths (exe:
 * weapons/fire/targeting-camera.md item 5, 0x49FCED), through the battle's
 * lens, a focal length of 480 over a picture 480 high (library/notes.md § The
 * SIZE unit, 0x44E0FE). */
const UNDER_THE_MIDDLE = -Math.tan((0xac / 4096) * 2 * Math.PI) / (240 / 480)

/** How far apart two pixels may be, over the three channels, and still be
 * the same thing drawn. */
const SAME = 24

const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length

/** The angle units of a turn, the exe's. */
const TURN = 4096
/** Signed difference a − b, wrapped to ±half a turn. */
const turned = (a: number, b: number): number => ((((a - b) % TURN) + TURN + TURN / 2) % TURN) - TURN / 2

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('fired, the camera rides the missile, the walk keys fly it and FIRE blows it up', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      GUIDED_MISSILE
    )
  ).toBe(true)

  // The press does nothing while the launcher is still coming out of the
  // pocket, so it is a press until the shot's fuse is lit — and no more
  // presses after that, since the next one would blow the missile up.
  await expect
    .poll(
      async () => {
        const lit = await page.evaluate(
          () => (window as unknown as { pow: { debug: MissileDebug } }).pow.debug.firing() !== null
        )
        if (!lit) await tap(page, 'fire')
        return lit
      },
      { timeout: 10_000, intervals: [100], message: 'the fire press to light the fuse' }
    )
    .toBe(true)
  await expect
    .poll(async () => (await missile(page)) !== null, { timeout: 5000, message: 'the missile to leave' })
    .toBe(true)

  // THE CAMERA RIDES IT: in its own view, behind it along its heading and
  // above it — mode 4 on the missile (0x47ABF3) — with the missile drawn in
  // the picture the lens takes.
  let seen: Look | null = null
  await expect
    .poll(
      async () => {
        seen = await look(page)
        return seen !== null && differing(seen.shown, seen.hidden) > 0
      },
      { timeout: 5000, intervals: [100], message: 'the missile in the picture the riding camera takes' }
    )
    .toBe(true)
  if (seen === null) throw new Error('no look was taken')
  const taken: Look = seen
  expect(taken.behind, 'the lens is not behind the missile').toBeLessThan(30)
  expect(taken.above, 'the lens is not above the missile').toBeGreaterThan(0)
  // exe: weapon-in-hand-stamp.md, 0x4A2277..0x4A2366 — aimed at the missile,
  // never past it, and then 0xAC above it (targeting-camera.md item 5): it sits
  // at the middle of the picture across, and that much under it.
  expect(Math.abs(taken.ndc.x), 'the missile is not in the middle of the picture across').toBeLessThan(0.05)
  expect(
    Math.abs(taken.ndc.y - UNDER_THE_MIDDLE),
    `the missile rides at ${taken.ndc.y.toFixed(3)} up and down, not ${UNDER_THE_MIDDLE.toFixed(3)}`
  ).toBeLessThan(0.05)

  // THE WALK KEYS FLY IT. Forward is the pad's UP, which noses it DOWN
  // (0x49489D, −0x40 a frame); left adds to the yaw (0x4948C7, +0x40).
  await holdClock(page)
  const before = await missile(page)
  if (before === null) throw new Error('the missile went before it was flown')
  await press(page, 'walkForward')
  await press(page, 'turnLeft')
  await advance(page, 300)
  await release(page, 'walkForward')
  await release(page, 'turnLeft')
  const after = await missile(page)
  if (after === null) throw new Error('the missile went while it was flown')
  const pitched = turned(after.pitch, before.pitch)
  const yawed = turned(after.yaw, before.yaw)
  expect(pitched, 'forward did not nose it down').toBeLessThan(0)
  expect(yawed, 'left did not turn it').toBeGreaterThan(0)
  // Whole frames of 0x40 each.
  expect(Math.abs(pitched % 0x40)).toBe(0)
  expect(Math.abs(yawed % 0x40)).toBe(0)

  // …AND FIRE ENDS IT where it is (0x494839 → 0x435B90).
  await tap(page, 'fire')
  await advanceUntil(page, 'the press to blow the missile up', async () => (await missile(page)) === null, 2000)
})
