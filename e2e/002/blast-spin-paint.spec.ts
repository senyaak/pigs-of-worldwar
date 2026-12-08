// PHASE 002 (app) — A PIG A BLAST THROWS IS DRAWN SPINNING.
//
// Play: "Летящая свинья вроде ещё крутится вокруг своей оси." The engine's half
// is unit/spin.spec.ts; this is the paint check (docs/testing.md): the DRAWN
// node's own turn, polled in the live scene while the flight runs, and again
// once it has settled.
//
// The throw is the debug fling (three/battle/debugSurface.ts `flingOther`)
// with a blast's spin put on it through the same seam a blast's own goes
// (lib/game/blast.ts, `BlastWorld.spin`): 346, what a grenade under the
// trotters gives (`movement/flight-spin.md`, 0x40A3CF..0x40A414).

import { expect, test } from '../app'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

interface SpinDebug {
  flingOther(speed?: number, spin?: number): { pig: number; x: number; z: number } | null
  nodeAt(id: number): { x: number; y: number; z: number; yaw: number } | null
}

const debugOf = (page: Page): { throwOther(spin: number): Promise<{ pig: number } | null>; yaw(pig: number): Promise<number> } => ({
  throwOther: (spin) =>
    page.evaluate((given) => {
      const pow = (window as unknown as { pow?: { debug?: SpinDebug } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up')
      return pow.debug.flingOther(undefined, given)
    }, spin),
  yaw: (pig) =>
    page.evaluate((id) => {
      const pow = (window as unknown as { pow?: { debug?: SpinDebug } }).pow
      if (!pow?.debug) throw new Error('no battle scene is up')
      const node = pow.debug.nodeAt(id)
      if (node === null) throw new Error(`no drawn pig ${id}`)
      return node.yaw
    }, pig)
})

test('a pig a blast throws turns on screen while it flies, and stops when it lands', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  // LIBERATE fields two full sides: somebody other than the acting pig to throw.
  await openBattle(page, 'LIBERATE')
  const debug = debugOf(page)

  const thrown = await debug.throwOther(346)
  expect(thrown, 'somebody other than the acting pig to throw').not.toBeNull()
  if (thrown === null) return
  const from = await debug.yaw(thrown.pig)

  // A spin of 346 is about 30° a frame (exe: movement/flight-spin.md, 0x46EACA),
  // so the drawn node is a full radian round within a handful of frames.
  await expect
    .poll(async () => Math.abs((await debug.yaw(thrown.pig)) - from), {
      message: 'the drawn pig never turned in the air'
    })
    .toBeGreaterThan(1)

  // …and once it has come to rest it stops turning (exe: 0x471600, the settle
  // zeroes the spin): two polls in a row read the same yaw.
  let last = await debug.yaw(thrown.pig)
  await expect
    .poll(
      async () => {
        const now = await debug.yaw(thrown.pig)
        const moved = Math.abs(now - last)
        last = now
        return moved
      },
      { message: 'the drawn pig never stopped turning', timeout: 20_000, intervals: [300] }
    )
    .toBeLessThan(1e-9)

  expect(app.errors()).toEqual([])
})
