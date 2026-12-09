// PHASE 001 (frame) — the debrief's spinning token: how fast it turns, which
// way, how the one object light colours it, and where the page stands it
// (three/objectLight.ts, three/tokenTurn.ts, ui/debriefTokens.ts). Pure, no
// Electron. Where it lands on the canvas is e2e/001/debrief-token.spec.ts.

import { test, expect } from '@playwright/test'

import { LIGHT_DIRECTION, lightColour, lightLevel } from '../src/renderer/src/three/objectLight'
import type { Direction } from '../src/renderer/src/three/objectLight'
import { TURN_STEPS, halfTurned, tokenRows, turned } from '../src/renderer/src/three/tokenTurn'
import { DIM_ALPHA } from '../src/renderer/src/three/tokenScene'
import {
  SPIN_MS,
  SPIN_STEP,
  advanceSpin,
  startSpin,
  tokenPlaces
} from '../src/renderer/src/ui/debriefTokens'

/** Steps the spin takes over `total` ms of frames `frame` ms long. */
const stepsOver = (total: number, frame: number): number => {
  const spin = startSpin()
  let steps = 0
  for (let at = 0; at < total; at += frame) steps += advanceSpin(spin, Math.min(frame, total - at))
  return steps
}

const unit = (v: Direction): Direction => {
  const length = Math.hypot(v[0], v[1], v[2])
  return [v[0] / length, v[1] / length, v[2] / length]
}

test('the tokens turn 1.2207 times a second, one turn in 0.819 s', { tag: '@nodata' }, () => {
  // exe: debrief/token.md § The spin, 0x484D40..0x484D80 — 0x19/4096 of a turn
  // for every whole 5 ms of the wall clock.
  expect(SPIN_STEP).toBe(0x19)
  expect(SPIN_MS).toBe(5)
  const turnsPerSecond = ((1000 / SPIN_MS) * SPIN_STEP) / TURN_STEPS
  expect(turnsPerSecond).toBeCloseTo(1.2207, 4)
  expect(1 / turnsPerSecond).toBeCloseTo(0.8192, 4)

  // Driven: 819.2 ms is one whole turn, short of the one step the carry holds back.
  const oneTurn = stepsOver(819.2 * 5, 40)
  expect(Math.abs((oneTurn * SPIN_STEP) / TURN_STEPS - 5)).toBeLessThanOrEqual(SPIN_STEP / TURN_STEPS)
})

test('the turn does not depend on the frame rate', { tag: '@nodata' }, () => {
  // exe: 0x484D4A..0x484D7C — the carry keeps what a frame did not turn, so
  // any frame length comes to the same steps over the same clock time.
  const reference = stepsOver(4000, 1)
  expect(reference).toBe(Math.floor((4000 - 1) / SPIN_MS))
  for (const frame of [7, 16, 33, 40, 100]) {
    expect(Math.abs(stepsOver(4000, frame) - reference), `${frame} ms frames`).toBeLessThanOrEqual(1)
  }
})

test('the angle starts at zero when the page opens and wraps at a turn', { tag: '@nodata' }, () => {
  // exe: 0x4845EE zeroes the angle, 0x484D74 keeps it to 0xFFF.
  const spin = startSpin()
  expect(spin.angle).toBe(0)
  advanceSpin(spin, 820)
  expect(spin.angle).toBe((163 * SPIN_STEP) & (TURN_STEPS - 1))
})

test('the side facing the player travels left to right', { tag: '@nodata' }, () => {
  // exe: debrief/token.md § The spin — θ grows with the angle, and the model
  // point turned onto the near side, (0, 0, −1), moves to +x; the page's
  // screen x is cx + f·x/z, so +x is to the right.
  for (const angle of [0, 0x400, 0xa00]) {
    const rows = tokenRows(angle)
    // The model direction that lands on (0, 0, −1): the rows are orthonormal.
    const near: Direction = [-rows[0][2], -rows[1][2], -rows[2][2]]
    expect(turned(near, rows)[2]).toBeCloseTo(-1, 9)
    expect(turned(near, tokenRows(angle + SPIN_STEP))[0]).toBeGreaterThan(0)
  }
})

test('the matrix turns about the vertical and stands the model the right way up', { tag: '@nodata' }, () => {
  // exe: 0x480BC0 writes y = −1 (0x480C33) and θ = (angle − 0x400) & 0xFFF
  // (0x480BD8): at angle 0x400 the turn is none.
  const rows = tokenRows(0x400)
  expect(turned([1, 0, 0], rows)).toEqual([1, 0, 0])
  expect(turned([0, 1, 0], rows)).toEqual([0, -1, 0])
  expect(turned([0, 0, 1], rows)).toEqual([0, 0, 1])
  // The baked half turn (0x482AFD, angle 0x800 about the vertical).
  expect(halfTurned([1, 2, 3])).toEqual([-1, 2, -3])
})

test('the one object light is a warm and a cool two-tone', { tag: '@nodata' }, () => {
  // exe: debrief/token.md § The light — L written at _d3d.dll 0x10011410..
  // 0x1001141E, (−0.891, 3.482, 0.891).
  expect(LIGHT_DIRECTION[0]).toBeCloseTo(-0.891, 3)
  expect(LIGHT_DIRECTION[1]).toBeCloseTo(3.482, 3)
  expect(LIGHT_DIRECTION[2]).toBeCloseTo(0.891, 3)
  // exe: _d3d.dll 0x10011600 — 112 facing away, 248 fully lit.
  expect(lightLevel(unit(LIGHT_DIRECTION))).toBe(248)
  expect(lightLevel(unit([0.891, -3.482, -0.891]))).toBe(112)
  // exe: _d3d.dll 0x100082CB..0x10008331, the pair written at 0x47F1B6..0x47F206.
  expect(lightColour(unit(LIGHT_DIRECTION))).toEqual([249, 215, 167])
  expect(lightColour(unit([0.891, -3.482, -0.891]))).toEqual([136, 147, 167])
})

test('a normal within 81.5 degrees of the light is fully lit', { tag: '@nodata' }, () => {
  // exe: debrief/token.md § The light — the gain saturates at N·L = 136/248.
  const toward = unit(LIGHT_DIRECTION)
  // Tilt off the light about an axis square to it.
  const side = unit([LIGHT_DIRECTION[1], -LIGHT_DIRECTION[0], 0])
  const tilted = (degrees: number): Direction => {
    const r = (degrees * Math.PI) / 180
    return [0, 1, 2].map((i) => toward[i] * Math.cos(r) + side[i] * Math.sin(r)) as unknown as Direction
  }
  expect(lightLevel(tilted(81))).toBe(248)
  expect(lightLevel(tilted(85))).toBeGreaterThan(112)
  expect(lightLevel(tilted(85))).toBeLessThan(248)
  expect(lightLevel(tilted(91))).toBe(112)
})

test('the page stands its tokens where the exe draws them', { tag: '@nodata' }, () => {
  // exe: 0x484C06, 0x484C52, 0x484D05 (step 750, 0x484D0E).
  const places = tokenPlaces({ finishing: true, survival: true, row: 3, earned: 1 })
  expect(places).toEqual([
    { x: 1950, y: 700, z: 7000, dim: false },
    { x: 1950, y: -500, z: 7000, dim: false },
    // x = 1950 + (750 − 750·3)/2 + 750·i; dimmed where collected <= i.
    { x: 1200, y: -1700, z: 7000, dim: false },
    { x: 1950, y: -1700, z: 7000, dim: true },
    { x: 2700, y: -1700, z: 7000, dim: true }
  ])
  expect(tokenPlaces({ finishing: true, survival: false, row: 0, earned: 0 })).toHaveLength(1)
  // exe: 0x480C84..0x480CA0 — a dimmed token's alpha byte is 100.
  expect(DIM_ALPHA * 255).toBeCloseTo(100, 9)
})
