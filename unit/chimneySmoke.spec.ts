// PHASE 002 (domain) — THE SMOKE OF A CHIMNEY, effect 0x3B (#928): when it lays a puff,
// how one flies and what is drawn of it, the wind it goes with, and how the pool holds it.
// Pure, no Electron. Which chimney smokes, in a whole battle: unit/chimneys.spec.ts.
//
// `effects/chimney-smoke.md` in the disasm repo, and its script for the flight.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CHIMNEY_PUFF, CHIMNEY_ROOM, advanceChimneySmoke, beginChimneySmoke, windDirection } from '../src/lib/game/chimneySmoke'
import type { ChimneySmoke } from '../src/lib/game/chimneySmoke'
import { windHeading } from '../src/lib/game/chimneys'
import { createEffectField } from '../src/lib/game/effectField'
import type { Effect } from '../src/lib/game/effects'
import { liveMotes, particleArray } from '../src/lib/game/particleSlots'
import type { Point } from '../src/lib/game/pose'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { moteSprite } from '../src/renderer/src/three/moteSprite'

/** exe: weapons/round-arms.md — 17 MEDIC DART's kind, whose end is effect 0x3F. */
const MEDIC_DART_KIND = 36

/** ROAD's, half its box over the record's middle. */
const AT: Point = { x: 10112, y: -3822, z: 8896 }

/** What a draw has to be for `rand()` to be this. */
const rolls = (rand: number): number => rand / 0x8000
/** …and for a jitter of 5 to be nothing: 512·5 >> 9 is 5 (0x48A6D6). */
const STILL = 0.5

/** A stream whose lay rolls are `lays` and whose jitters are all nothing. A step draws one
 * for the lay and then three for each puff up. */
const steady = (one: () => ChimneySmoke, rand: number): { random: Random; drawn: () => number } => {
  let left = 0
  let drawn = 0
  return {
    drawn: () => drawn,
    random: () => {
      drawn += 1
      if (left > 0) {
        left -= 1
        return STILL
      }
      const { array } = one()
      left = 3 * (array.live + (rand % 2 === 0 || array.live < 3 ? 1 : 0))
      return rolls(rand)
    }
  }
}

const smoking = (rand: number, wind = 0) => {
  const smoke = beginChimneySmoke(AT, wind, particleArray(CHIMNEY_ROOM))
  const { random, drawn } = steady(() => smoke, rand)
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) advanceChimneySmoke(smoke, AT, random)
  }
  return { smoke, steps, drawn }
}

test.describe('#928 R1: when it lays a puff', () => {
  test('one is there when it is made, going up 40', { tag: '@nodata' }, () => {
    const { smoke } = smoking(1)
    // exe: 0x489143..0x48914D — type 0x2D, (0, 40, 0), y up.
    expect(smoke.array.slots).toEqual([{ ...AT, dx: 0, dy: -40, dz: 0, age: 0, kind: CHIMNEY_PUFF }])
    // exe: 0x487DDE, 0x487FE6, 0x488064 — the count table's forty.
    expect(CHIMNEY_ROOM).toBe(40)
  })

  test('an even roll lays one every frame, thirty-three of them up at once', { tag: '@nodata' }, () => {
    // exe: 0x48BB01..0x48BB12 — `rand()` even. A puff made in one update is out in its
    // thirty-fourth: 3 a frame to 100 (0x487189, 0x48A783).
    const { smoke, steps } = smoking(2)
    steps(5)
    expect(smoke.array.live).toBe(6)
    steps(100)
    expect(smoke.array.live).toBe(33)
  })

  test('an odd one lays one only while fewer than three are up', { tag: '@nodata' }, () => {
    const { smoke, steps } = smoking(1)
    const up: number[] = []
    for (let i = 0; i < 37; i++) {
      steps(1)
      up.push(smoke.array.live)
    }
    // exe: 0x48BB14..0x48BB18 — the count is looked at ahead of the pass that puts puffs out
    // (0x48A783). The first two updates lay; Init's puff and the first's go out together in
    // the thirty-fourth, the second's in the one after, and each of the next three lays.
    expect(up).toEqual([2, ...Array<number>(32).fill(3), 1, 1, 2, 3])
  })

  test('it rolls once a frame whatever it does, and three for every puff up', { tag: '@nodata' }, () => {
    const { steps, drawn } = smoking(1)
    // exe: 0x48BB01 ahead of the count's test; 0x48A6D6..0x48A735 — a jitter an axis.
    steps(1)
    expect(drawn()).toBe(1 + 3 * 2)
    steps(1)
    expect(drawn()).toBe(1 + 3 * 2 + 1 + 3 * 3)
    steps(1)
    expect(drawn()).toBe(1 + 3 * 2 + 2 * (1 + 3 * 3))
  })

  test('off the battle\'s stream it is about every other frame', { tag: '@nodata' }, () => {
    const smoke = beginChimneySmoke(AT, 0, particleArray(CHIMNEY_ROOM))
    const random = seeded(928)
    let laid = 0
    for (let i = 0; i < 4000; i++) {
      advanceChimneySmoke(smoke, AT, random)
      // One laid in this update has taken one step of its age.
      laid += liveMotes(smoke.array.slots).filter(({ age }) => age === 3).length
    }
    // exe: 0x48BB0B — the roll's lowest bit.
    expect(laid / 4000).toBeGreaterThan(0.45)
    expect(laid / 4000).toBeLessThan(0.55)
  })
})

test.describe('#928 R2: how a puff flies', () => {
  test('up and along, each frame fifteen sixteenths of its speed and the wind\'s push', { tag: '@nodata' }, () => {
    const { smoke, steps } = smoking(1)
    // [measured] effects/chimney-smoke.py, W = 0: how far it is from the point after so many
    // updates, up and along +z, and its speed. The arm is 0x48BB4E..0x48BBF6 and every
    // division in it is cut toward zero.
    const flight = [
      { after: 1, up: 37, along: 3, climbs: 37, drifts: 3 },
      { after: 5, up: 158, along: 35, climbs: 27, drifts: 11 },
      { after: 10, up: 263, along: 117, climbs: 17, drifts: 19 },
      { after: 20, up: 368, along: 362, climbs: 6, drifts: 29 },
      { after: 33, up: 383, along: 785, climbs: 0, drifts: 33 }
    ]
    const [puff] = smoke.array.slots
    let taken = 0
    for (const { after, up, along, climbs, drifts } of flight) {
      steps(after - taken)
      taken = after
      expect(puff.age, `${after}`).toBe(3 * after)
      expect([puff.x - AT.x, AT.y - puff.y, puff.z - AT.z], `after ${after}`).toEqual([0, up, along])
      expect([puff.dx, 0 - puff.dy, puff.dz], `after ${after}`).toEqual([0, climbs, drifts])
    }
    // exe: 0x48A783 — at 102 it is out.
    steps(1)
    expect(liveMotes(smoke.array.slots)).not.toContain(puff)
  })

  test('it shakes by five on every axis', { tag: '@nodata' }, () => {
    const at = (draw: number): number[] => {
      const smoke = beginChimneySmoke(AT, 0, particleArray(CHIMNEY_ROOM))
      let first = true
      advanceChimneySmoke(smoke, AT, () => {
        if (!first) return draw
        first = false
        return rolls(1)
      })
      const [puff] = smoke.array.slots
      return [puff.x - AT.x, AT.y - puff.y, puff.z - AT.z]
    }
    // exe: 0x487187 (5), 0x48A6D6..0x48A735 — −5..+4, on top of (0, 37, 3).
    expect(at(0)).toEqual([-5, 32, -2])
    expect(at(0.9999)).toEqual([4, 41, 7])
  })

  test('a dim dark grey, 125 across and growing to 600, that fades as it goes', { tag: '@nodata' }, () => {
    // exe: 0x487171..0x487193 — colour 0x294A, size 1, growth 4, step 3, jitter 5.
    const [r, g, b] = CHIMNEY_PUFF.colour
    expect((r << 10) | (g << 5) | b).toBe(0x294a)
    const drawn = (age: number) =>
      moteSprite({ ...AT, dx: 0, dy: 0, dz: 0, age, kind: CHIMNEY_PUFF }, 480)
    // exe: effects/particle-sprite.md § The size — 12.5 · (10 + 4·age/10) at 640x480
    // (0x489CCB..0x489D16), the tenth cut.
    expect(drawn(0).width).toBeCloseTo(125, 6)
    expect(drawn(3).width).toBeCloseTo(137.5, 6)
    expect(drawn(99).width).toBeCloseTo(612.5, 6)
    // exe: effects/particle-sprite.md § The record — brightness 16 is k = 100 − age, and a
    // channel c·k/16 of 255 (0x489CD7..0x489D90).
    expect(drawn(3).colour.map((one) => Math.round(one * 255))).toEqual([60, 60, 60])
    expect(drawn(99).colour.map((one) => Math.round(one * 255))).toEqual([0, 0, 0])
  })
})

test.describe('#928 R3: the wind', () => {
  const sail = (name: string, yaw: number) => {
    const fields = new Int16Array(31)
    fields[5] = yaw
    return { name, fields }
  }
  const never = (): number => {
    throw new Error('the wind was rolled')
  }

  test('it blows a quarter turn from its heading, 128 long', { tag: '@nodata' }, () => {
    // exe: 0x487955..0x487A92 — (−sin W, 0, cos W) · 128, each word cut toward zero.
    expect(windDirection(0)).toEqual({ x: 0, z: 128 })
    expect(windDirection(0x400)).toEqual({ x: -128, z: 0 })
    expect(windDirection(0x800)).toEqual({ x: 0, z: -128 })
    expect(windDirection(0xc00)).toEqual({ x: 128, z: 0 })
    const { x, z } = windDirection(0x200)
    expect(Math.abs(x + 128 * Math.SQRT1_2)).toBeLessThan(1)
    expect(Math.abs(z - 128 * Math.SQRT1_2)).toBeLessThan(1)
  })

  test('a puff goes with it', { tag: '@nodata' }, () => {
    const { smoke, steps } = smoking(1, 0x400)
    const [puff] = smoke.array.slots
    steps(33)
    // The flight above, a quarter turn round.
    expect([puff.x - AT.x, AT.y - puff.y, puff.z - AT.z]).toEqual([-785, 383, 0])
  })

  test('its heading is the sails\' yaw, and of two the half of their sum', { tag: '@nodata' }, () => {
    // exe: 0x48D204..0x48D223 — the first as it is, the next halved with it, cut toward zero.
    expect(windHeading([sail('WIN_SH', 0x300)], never)).toBe(0x300)
    expect(windHeading([sail('WIND2H', 100), sail('WIN_SH', 301)], never)).toBe(200)
    expect(windHeading([sail('WIN_SH', 100), sail('WIN_SH', 200), sail('WIN_SH', 0)], never)).toBe(75)
    expect(windHeading([sail('WIN_SH', -100), sail('WIN_SH', -1)], never)).toBe(-50)
    // exe: 0x48D1F4, 0x48D1FC — kinds 0x33 and 0x37 alone.
    expect(windHeading([sail('WIN_SV', 0x500), sail('CHIM', 0x810), sail('WIN_SH', 0)], never)).toBe(0)
  })

  test('with no sails it is rolled', { tag: '@nodata' }, () => {
    // exe: 0x48F010..0x48F01A — `rand() & 0xFFF`.
    expect(windHeading([sail('WIN_SV', 0x500)], () => 0x5123)).toBe(0x123)
  })
})

test.describe('#928: the smoke in the battle\'s list', () => {
  const start = (seed = 1) => {
    const field = createEffectField(seeded(seed))
    const smoke = field.chimney(AT, 0)
    if (smoke === null) throw new Error('an empty pool has a slot')
    const frames = (n: number): void => {
      for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
    }
    return { field, smoke, frames }
  }
  const up = (one: Effect): number => liveMotes(one.particles.slots).length

  test('it has no end, and no wait counts it', { tag: '@nodata' }, () => {
    const { field, smoke, frames } = start()
    for (let i = 0; i < 20; i++) {
      frames(100)
      expect(field.all()).toEqual([smoke])
      expect(up(smoke)).toBeGreaterThanOrEqual(2)
    }
    expect(field.busy()).toBe(false)
  })

  test('the pool keeps it', { tag: '@nodata' }, () => {
    // exe: 0x489168 calls 0x487410 — one of the ids the pool passes by.
    const { field, smoke } = start()
    for (let i = 0; i < 120; i++) field.roundOver(MEDIC_DART_KIND, { x: i, y: -100_000, z: 0 })
    expect(field.all()).toHaveLength(50)
    expect(field.all()[0]).toBe(smoke)
  })

  test('finished, it takes one update more and is gone with every puff in the air', { tag: '@nodata' }, () => {
    const { field, smoke, frames } = start()
    frames(40)
    expect(up(smoke)).toBeGreaterThan(5)
    // exe: 0x48D6F9 sets `[eff+0x31]`; 0x4A8985 deletes it after its own update.
    smoke.finished = true
    expect(field.all()).toEqual([smoke])
    frames(1)
    expect(field.all()).toEqual([])
  })

  test('a warp of the debug surface leaves it', { tag: '@nodata' }, () => {
    const { field, smoke, frames } = start()
    field.roundOver(MEDIC_DART_KIND, { x: 0, y: -100_000, z: 0 })
    frames(3)
    field.clear()
    expect(field.all()).toEqual([smoke])
    frames(3)
    expect(up(smoke)).toBeGreaterThanOrEqual(3)
  })
})
