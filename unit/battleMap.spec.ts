// PHASE 002 (drawing) — the battle map's ENTRANCE: how fast it slides in.
//
// The real drawer (ui/battleMap.ts) on a recording stand-in for the canvas, so
// it runs with no window. What is read is where the board is laid down: how far
// below its place it stands in each picture.

import { test, expect } from '@playwright/test'

import { createBattleMap } from '../src/renderer/src/ui/battleMap'
import type { BattleMap } from '../src/renderer/src/ui/battleMap'

/** A battle step, in seconds. exe: scale/frame-rate.md, 0x48F02B — 40 ms, and
 * one picture a pass that ran a step, 0x47FC49. */
const STEP = 0.04
const VIEW = { width: 640, height: 480 }

/**
 * How far below its place the board stands in each of the entrance's twenty
 * pictures. exe: scanner/chain.md § Per frame: the slide, 0x4582F0 — the
 * counter goes up by one BEFORE the table 0x4D1958 is read, so the first
 * picture shows the first of its twenty entries, and the offset is 200 less
 * twice the entry.
 */
const BELOW = [200, 200, 190, 180, 174, 170, 156, 140, 130, 120, 60, 20, 10, 0, 6, 10, 4, 0, 0, 0]

/** The two browser names `BattleMap.ground` makes its picture with. */
const browser = globalThis as unknown as Record<'ImageData' | 'createImageBitmap', unknown>
const had = { ImageData: browser.ImageData, createImageBitmap: browser.createImageBitmap }

test.beforeAll(() => {
  browser.ImageData = class {
    constructor(
      readonly data: Uint8ClampedArray,
      readonly width: number,
      readonly height: number
    ) {}
  }
  browser.createImageBitmap = async (pixels: { width: number; height: number }) => ({
    width: pixels.width,
    height: pixels.height,
    close: () => undefined
  })
})

test.afterAll(() => {
  Object.assign(browser, had)
})

/** A map with a picture of the level on it, at the start of its battle. */
async function opened(): Promise<BattleMap> {
  const map = createBattleMap()
  await map.ground({ size: 64, rgba: new Uint8Array(64 * 64 * 4) } as Parameters<BattleMap['ground']>[0])
  return map
}

/** Draw one picture, `delta` seconds after the last; the board's lowest point. */
function lowest(map: BattleMap, delta: number): number {
  let low = -Infinity
  const point = (_x: number, y: number): void => {
    low = Math.max(low, y)
  }
  const nothing = (): void => undefined
  const context = {
    save: nothing,
    restore: nothing,
    beginPath: nothing,
    closePath: nothing,
    clip: nothing,
    transform: nothing,
    drawImage: nothing,
    moveTo: point,
    lineTo: point
  } as unknown as CanvasRenderingContext2D
  map.draw(context, VIEW.width, VIEW.height, {
    delta,
    eye: { x: 0, z: 0, heading: 0 },
    blips: [],
    gauge: false,
    mapView: false
  })
  return low
}

/** Where the board's lowest point is once it is in its place. */
async function inPlace(): Promise<number> {
  const map = await opened()
  return lowest(map, 10)
}

test('R1: the entrance is one entry a battle step, twenty steps, 0.8 s', { tag: '@nodata' }, async () => {
  const place = await inPlace()
  const map = await opened()
  const seen: number[] = []
  const there: boolean[] = []
  for (let picture = 0; picture < BELOW.length; picture++) {
    seen.push(Math.round(lowest(map, STEP) - place))
    there.push(map.arrived())
  }
  expect(seen).toEqual(BELOW)
  // exe: scanner/chain.md, 0x4582F0 — the counter stops at 20, not before.
  expect(there).toEqual([...new Array(19).fill(false), true])
})

test('R1: the pace is the battle step\'s whatever the screen draws at', { tag: '@nodata' }, async () => {
  const place = await inPlace()
  const map = await opened()
  // A screen eight times as fast as the step (a 200th of a second a picture):
  // each entry holds for its whole 40 ms, stepped and not smoothed between.
  // exe: scanner/chain.md, 0x4582F0; scale/frame-rate.md, 0x47FC49.
  const perStep = 8
  // Read in the middle of each step, clear of the rounding at its ends.
  for (let picture = 0; picture < BELOW.length; picture++) {
    const during = Array.from({ length: perStep }, () => Math.round(lowest(map, STEP / perStep) - place))
    expect(during.slice(1, -1), `step ${picture + 1}`).toEqual(new Array(perStep - 2).fill(BELOW[picture]))
  }
})
