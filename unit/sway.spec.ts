// PHASE 002 (domain) — THE SWAY DOWN THE RIFLE CAM (#1862): how large a step is,
// and when one is taken. That it moves the pig, and whose sights it leaves alone,
// is unit/swayBattle.spec.ts.
//
// `[exe]`, the disasm repo: `weapons/fire/sights-sway.md`, 0x495470; the shares
// and the largest steps below are its § The step, off its script.

import { expect, test } from '@playwright/test'

import { SKILL } from '../src/lib/game/skills'
import { SWAY_GROWS, createSway, swayDivisor } from '../src/lib/game/sway'
import type { Swayed } from '../src/lib/game/sway'

const GUN: Swayed = { holding: SKILL.RIFLE, zoom: 0 }
const sniper = (zoom: number): Swayed => ({ holding: SKILL.SNIPER_RIFLE, zoom })

/** A quarter of a turn, as `rand` draws it: 4096 parts to the whole. */
const QUARTER = 1024

/** `rand` giving these one after another, and how many it has given. */
const rigged = (...draws: number[]): { rand: () => number; drawn: () => number } => {
  let at = 0
  return { rand: () => draws[at++ % draws.length], drawn: () => at }
}

/** The view held for `passes` of the exe's already. */
const heldFor = (what: Swayed, passes: number): ReturnType<typeof createSway> => {
  const sway = createSway()
  for (let pass = 0; pass < passes; pass++) sway.step(what, 1, () => 0)
  return sway
}

test('R1 the aim takes the sine of the first draw and the heading the cosine of the second', { tag: '@nodata' }, () => {
  // exe: 0x4954B6..0x495526 then 0x495536..0x495675, and their twins — 4096 over the
  // first pass's 1534 is 2.
  for (const [draws, aim, turn] of [
    [[QUARTER, QUARTER], 2, 0],
    [[3 * QUARTER, QUARTER], -2, 0],
    [[0, 0], 0, 2],
    [[0, 2 * QUARTER], 0, -2],
    // The draw is masked to the turn (0x4954BB): past it, round again.
    [[4096 + QUARTER, 4096], 2, 2]
  ] as const) {
    expect(createSway().step(GUN, 1, rigged(...draws).rand), `${draws}`).toEqual({ aim, turn })
  }
})

test('R1 one step a pass of 40 ms, the first as the view comes up', { tag: '@nodata' }, () => {
  // exe: 0x47FC23 — once a picture, 25 a second; the battle's own step is a 60th.
  const sway = createSway()
  const { rand, drawn } = rigged(QUARTER)
  const seen = Array.from({ length: 60 }, () => {
    const before = drawn()
    sway.step(GUN, 25 / 60, rand)
    return drawn() - before
  })
  expect(seen[0]).toBe(2)
  expect(drawn()).toBe(2 * 25)
  expect(Math.max(...seen)).toBe(2)
})

/** Of the 4096 angles a draw can be, the share that moves an axis, and by how much at
 * most once the single one each way that is a whole 4096 is left out. */
const shape = (what: Swayed, pass: number): { moves: number; most: number } => {
  const steps = Array.from({ length: 4096 }, (_, draw) => Math.abs(heldFor(what, pass - 1).step(what, 1, () => draw).aim))
  const rest = [...steps].sort((a, b) => a - b).slice(0, -2)
  return { moves: Math.round((100 * steps.filter((one) => one > 0).length) / 4096), most: rest[rest.length - 1] }
}

test('R1 R3 a gun’s steps grow for twenty seconds and no further', { tag: '@nodata' }, () => {
  // exe: sights-sway.md § The step; 0x4955D6..0x4955F9, 0x495492..0x49549F.
  for (const [pass, divisor, moves, most] of [
    [1, 1534, 76, 2],
    [100, 1332, 79, 3],
    [250, 1024, 84, 3],
    [375, 768, 88, 5],
    [500, 512, 92, 7]
  ] as const) {
    expect(swayDivisor(GUN, pass)).toBe(divisor)
    expect(shape(GUN, pass), `pass ${pass}`).toEqual({ moves, most })
  }
  expect(shape(GUN, SWAY_GROWS + 300)).toEqual({ moves: 92, most: 7 })
})

test('R4 11 SNIPER RIFLE is steadier, and steadier the deeper it is zoomed', { tag: '@nodata' }, () => {
  // exe: 0x4954E5..0x49551A — the first pass with the zoom's own first 32, full zoom
  // just reached, then the 500th pass by the zoom.
  expect(swayDivisor(sniper(32), 1)).toBe(2054)
  expect(swayDivisor(sniper(4096), 128)).toBe(2810)
  for (const [zoom, divisor, moves, most] of [
    [512, 1152, 82, 3],
    [1024, 1280, 80, 3],
    [2048, 1536, 76, 2],
    [4096, 2048, 67, 1],
    [8192, 3072, 46, 1]
  ] as const) {
    expect(swayDivisor(sniper(zoom), 500)).toBe(divisor)
    expect(shape(sniper(zoom), 500), `zoom ${zoom}`).toEqual({ moves, most })
  }
})

test('R3 the view let go and back up starts from the smallest again', { tag: '@nodata' }, () => {
  // exe: 0x492ECF — the count zeroed on the pass the view comes up.
  const sway = heldFor(GUN, 500)
  const largest = (): number => sway.step(GUN, 1, rigged(QUARTER).rand).aim
  expect(largest()).toBe(8)
  sway.rest()
  expect(largest()).toBe(2)
})
