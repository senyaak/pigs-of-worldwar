// PHASE 002 (domain) — A PIG THROWN UP A SLOPE OFF THE PIECE IT STANDS ON (#1811): the ramp
// or the roof it is leaving does not hold it. It flies as it would from the same height with
// nothing under it.
//
// `[exe]`, the disasm repo: a contact answers a body only when the two are closing, and with
// its whole velocity (0x41211D..0x41212C, `movement/pig-contact.md`); and it is looked for
// where the step has ended (0x402610, `movement/box-box.md`).

import { expect, test } from '@playwright/test'

import { SHAPE_PIECE, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { fromExeSpeed } from '../src/lib/game/ballistics'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { flingVelocity } from '../src/lib/game/tumble'
import type { Velocity } from '../src/lib/game/tumble'
import { bridgeRamp } from './bridgeRamp'
import { crate, put, scene } from './shoveScene'

/** A shipped STR06PPP's box, 1024 along by 512 up by 2048 across, its middle at x 0, z 0:
 * a roof, 26.54 degrees (`objects/ramps.md` § Which pieces, and how far). */
const roof = (): MapObject => {
  const fields = new Int16Array(31)
  fields[1] = 256
  fields[5] = 0x400
  fields[8] = 32
  fields[9] = 8
  fields[10] = 16
  fields[11] = SHAPE_PIECE
  return objectFromFields('STR06PPP', fields)
}

/** Where a pig in the air is, and what it is moving at. */
type Passed = Point & Velocity

/** The way of a pig thrown from (0, `y`) toward +x, which is up the slope, till it is down;
 * `thuds`, how many steps of it had gone at each thud of it. */
const fly = (objects: MapObject[], y: number, speed: number, pitch: number): { way: Passed[]; thuds: number[] } => {
  const { engine, friend, heard, until } = scene({ objects })
  put(friend, 0, y, 0)
  engine.battle.fling(friend, flingVelocity(fromExeSpeed(speed), Math.PI / 2, (pitch * Math.PI) / 180))
  const way: Passed[] = []
  const thuds: number[] = []
  heard.length = 0
  until('down', () => {
    way.push({ ...friend.position, ...engine.battle.motion(friend) })
    for (const { kind } of heard.splice(0)) if (kind === 'thudded') thuds.push(way.length - 1)
    return !engine.battle.aloft(friend)
  })
  return { way, thuds }
}

const highest = (way: readonly Passed[]): number => Math.max(...way.map(({ y }) => -y))

for (const [name, piece, slope, speed, pitch] of [
  ['a 45 degree ramp, 30 a frame at 60 degrees', bridgeRamp(), 1, 30, 60],
  ['a roof, 30 at 60', roof(), 0.5, 30, 60],
  ['a roof, 24 at 60', roof(), 0.5, 24, 60],
  ['a roof, 40 at 45', roof(), 0.5, 40, 45],
  ['a roof, 80 at 45', roof(), 0.5, 80, 45]
] as const) {
  test(`${name}: WHEN a pig is thrown up the slope THEN it leaves it, and has touched nothing on the way`, { tag: '@nodata' }, () => {
    const y = new ObstacleField([piece]).standOn(0, 0, -1000, 0)
    if (y === null) throw new Error('nothing to stand on')
    const { way: off, thuds } = fly([piece], y, speed, pitch)
    const { way: free } = fly([crate], y, speed, pitch)
    // For as long as it rises faster than the slope does it is leaving it, and its way is
    // the one it has over open ground. Past that it closes on the slope and may meet it.
    const leaving = free.findIndex((at, step) => {
      if (step === 0) return false
      const was = free[step - 1]
      return was.y - at.y <= (at.x - was.x) * slope
    })
    expect(leaving).toBeGreaterThan(3)
    expect(off.slice(0, leaving)).toEqual(free.slice(0, leaving))
    expect(thuds.every((step) => step >= leaving), `heard at ${thuds.join()}`).toBe(true)
    expect(highest(off)).toBeGreaterThanOrEqual(highest(free) - 1e-9)
  })
}
