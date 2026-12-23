// PHASE 002 — A ROOF IS DRAWN AT ITS OWN SLOPE.
//
// `[exe]` `objects/ramps.md` § Which pieces, and how far, in the disasm repo: the
// roofs of the ST, W1 and SN building sets are of a tilted kind (0x4AA9A0..0x4AA9A8)
// and each is turned by its record's rise over its run (0x4AAD65), 302 of 4096ths,
// which the draw takes (0x45E110). `e2e/002/ramp.spec.ts` pins the number against the
// files; here is the slope as the canvas has it.
//
// The eye stands level with the roof's middle and looks along its length, so it is in
// the slope's own plane and sees the slope as one straight line. Each column of pixels
// is read with the roof and without it (docs/testing.md § A debug read is not a paint
// check), and the highest one the roof changes is on that line.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { holdClock } from '../heldClock'
import { openBattle } from '../load'
import { picture, world } from '../recordLook'
import type { Spot } from '../recordLook'
import { modelRotationY, parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { HEIGHT_SCALE } from '../../src/lib/game/terrain'

type Page = import('@playwright/test').Page

/** How far off the roof's middle the eye stands: past the end of the longest, which
 * reaches 1024. */
const EYE_OUT = 2400
/** How far from the middle up to its high end, 512 out, the slope is read, on the
 * roof's near end. Its lower half is not read: the eave turned up along its low edge
 * stands over the line. */
const READ_OUT = 450
/** How many columns of pixels are read. */
const COLUMNS = 41
/** Two pixels closer than this, over the three channels, are the same thing drawn
 * (e2e/002/turning-pieces.spec.ts). */
const SAME = 24

/** The line the canvas has where the slope is: its angle, degrees, positive up to the
 * right, and how far the worst column is off it, pixels. */
interface Line {
  angle: number
  off: number
  columns: number
}

const slopeOnCanvas = (
  page: Page,
  look: { eye: Spot; at: Spot; near: number },
  roof: MapObject['id'],
  others: MapObject['id'][]
): Promise<Line> =>
  page.evaluate(
    ({ eye, at, near, roof, others, out, columns, same }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { projection, width, height } = pow.debug.lensFrom(eye, at)
      // Pixels to a world unit on the near end's plane; the same both ways.
      const scale = (projection[5] * height) / 2 / near
      const reach = Math.floor(out * scale)
      const across = Array.from({ length: columns }, (_, i) => Math.round((i / (columns - 1)) * reach))
      const down = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach)
      const spots = across.flatMap((x) =>
        down.map((y): [number, number] => [Math.floor(width / 2) + x, Math.floor(height / 2) + y])
      )
      const whole = pow.debug.pixelsFrom(eye, at, spots, others)
      const without = pow.debug.pixelsFrom(eye, at, spots, [...others, roof])
      const line = across.flatMap((x, column) => {
        const highest = down.findIndex((_, row) => {
          const i = column * down.length + row
          return whole[i].reduce((sum, channel, c) => sum + Math.abs(channel - without[i][c]), 0) > same
        })
        return highest === -1 ? [] : [{ x, up: -down[highest] }]
      })
      const mean = (of: number[]): number => of.reduce((sum, one) => sum + one, 0) / of.length
      const x = mean(line.map((one) => one.x))
      const up = mean(line.map((one) => one.up))
      const slope =
        line.reduce((sum, one) => sum + (one.x - x) * (one.up - up), 0) /
        line.reduce((sum, one) => sum + (one.x - x) ** 2, 0)
      return {
        angle: (Math.atan(slope) * 180) / Math.PI,
        off: Math.max(...line.map((one) => Math.abs(one.up - up - slope * (one.x - x)))),
        columns: line.length
      }
    },
    { ...look, roof, others, out: READ_OUT, columns: COLUMNS, same: SAME }
  )

for (const [map, name] of [
  ['MASHED', 'STR06PPP'],
  ['BAY', 'W1R06PPP'],
  ['ICEFLOW', 'SNR05PPP']
] as const) {
  test(`${map}: ${name} slopes 26.54° on the canvas, up its own way`, async ({ app }) => {
    const { page } = app
    const records = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${map}.POG`)))
    const roofs = records.filter((one) => one.name === name)
    expect(roofs.length, `${map} places the roof`).toBeGreaterThan(0)
    await openBattle(page, map)
    await holdClock(page)
    for (const roof of roofs) {
      const middle = { x: roof.x, y: -roof.y * HEIGHT_SCALE, z: roof.z }
      const turn = modelRotationY(roof.yaw)
      // Its length is its own z, and its high end its own +x, game space.
      const along = { x: Math.sin(turn), z: Math.cos(turn) }
      const eye = world({ ...middle, x: middle.x - along.x * EYE_OUT, z: middle.z - along.z * EYE_OUT })
      const at = world(middle)
      await picture(page, eye, at, `roof-tilt-${map}-${roof.id}.png`)
      const others = records.flatMap((one) => (one.id === roof.id ? [] : [one.id]))
      const line = await slopeOnCanvas(page, { eye, at, near: EYE_OUT - roof.box.z / 2 }, roof.id, others)
      const said = `${name} ${roof.id}: ${JSON.stringify(line)}`
      console.log(said)
      expect(line.columns, said).toBe(COLUMNS)
      expect(line.off, `the slope is one straight line: ${said}`).toBeLessThan(3)
      // Seen from its own −z end, its own +x, the way it climbs, is to the right.
      // exe: objects/ramps.md, 0x4AAD65 — atan2(512, 1024) in whole 4096ths, 302.
      expect(line.angle, said).toBeGreaterThan((302 * 360) / 4096 - 0.5)
      expect(line.angle, said).toBeLessThan((302 * 360) / 4096 + 0.5)
    }
    expect(app.errors()).toEqual([])
  })
}
