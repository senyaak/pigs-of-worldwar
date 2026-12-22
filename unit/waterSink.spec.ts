// PHASE 002 (domain) — what the water does with a projectile it PUTS OUT: it
// stops dead where it touched and sinks, 32 a frame for 25 frames, then is gone
// with no blast and no sound. Pure, no Electron.
//
// `weapons/fire/water-one-handler-no-depth.md` § And the douse STOPS it, in the
// disasm repo: the douse (0x437CCE..0x437D4B) zeroes the body's velocity and
// spin (0x4A9EE0), takes it out of the world's list (0x4A9E50) and sets the sink
// counter `[proj+0x86]` = 0x19 (0x437D3B); the update lowers it 0x20 a frame
// while the counter runs (0x435F8E..0x435FE0) and finishes it with state 6
// (0x435FF0), the destructor taking its quiet branch (0x4328C9).
// `weapons/fire/water-douse.md` § Step by step: the douse's own world step
// already runs the sink arm, the contact pump coming before the object walk
// (0x4A8955, then 0x4A895A) — steps 1..25 leave it 32..800 under the touch,
// and step 26 ends it.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBullets } from '../src/lib/game/bullets'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { NO_BODY } from '../src/lib/game/body'
import { ObstacleField } from '../src/lib/game/obstacles'
import { fromExeY } from '../src/lib/game/terrain'
import { sinkFor, startSink } from '../src/lib/game/waterSink'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

const ROCKET = 15
const GRENADE = 19
/** 0x80 of 4096 below the level: a 15 ROCKET at 300 a frame meets the water
 * fast and GRAZING, which its kind douses all the same (0x437CB0). */
const FLAT = -0x80
/** Straight down: a grenade dropped into the water PLUNGES (0x437C92). */
const DOWN = -1024

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 99,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** A pond everywhere — water tiles of type 4, the sheet at 0 — with the hand
 * or the muzzle at `from` and nobody in the way. */
const pond = (from: { x: number; y: number; z: number }) => {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const shared = {
    pigs: () => [],
    targets: [],
    present: () => true,
    training: false,
    query: terrain(
      () => 0,
      () => ({ type: TILE_WATER | 4 })
    ),
    pose: { boneToWorld: () => from },
    random: () => 0.5
  }
  // No mine anywhere: the pond's tiles carry only the water bit.
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const world = { ...shared, obstacles: new ObstacleField([]), mines }
  return {
    heard,
    bullets: createBullets(world, emit),
    lobs: createLobs(world, emit),
    shooter: pigAt(from.x, from.z)
  }
}

/** What a sink looks like from outside, run at the engine's own step: where
 * the water touched it (the douse's own report), where the thing stood after
 * each step from the douse's on, and how many steps it lasted after the
 * douse's. `where` is null once it is gone. */
const watch = (
  step: () => void,
  where: () => { x: number; y: number; z: number } | null,
  heard: BattleEvent[]
): { at: { x: number; y: number; z: number }; depths: number[]; steps: number; after: BattleEvent[] } => {
  let steps = 0
  while (!heard.some((one) => one.kind === 'doused')) {
    step()
    steps++
    if (steps > 600) throw new Error('it never met the water')
  }
  const doused = heard.find((one) => one.kind === 'doused')
  if (doused === undefined || doused.kind !== 'doused') throw new Error('no douse was told')
  const at = doused.at
  if (where() === null) throw new Error('it was gone on the step the water put it out')
  const told = heard.length
  const depths: number[] = []
  let gone = 0
  for (; gone < 600; gone++) {
    const now = where()
    if (now === null) break
    // It goes straight DOWN: nothing moves it along the surface.
    expect(now.x).toBe(at.x)
    expect(now.z).toBe(at.z)
    depths.push(now.y - at.y)
    step()
  }
  return { at, depths: [...new Set(depths)], steps: gone, after: heard.slice(told) }
}

/** exe: 0x437D3B — the douse sets the sink counter to 0x19 frames. */
const FRAMES = 0x19
/** exe: 0x435FCA — the body's y lowered by 0x20 a frame; a height, so through
 * `fromExeY` (16 in this world). */
const STEP = fromExeY(0x20)
/** The steps of the battle's clock that 25 of the exe's frames take: from the
 * douse's frame, whose step lowers it, to the 26th, which ends it
 * (water-douse.md § Step by step). */
const SINK_STEPS = Math.round((FRAMES * FRAME_SECONDS) / STEP_SECONDS)
/** exe: water-douse.md § Step by step — where it stands after each of steps
 * 1..25, below where it touched: 32 to 800, so 16 to 400 in this world. It
 * is never seen at the touch itself. */
const DEPTHS = Array.from({ length: FRAMES }, (_, k) => (k + 1) * STEP)

test('R1: a 15 ROCKET the water puts out stops dead and sinks 32 a frame for 25 frames, then is gone in silence', { tag: '@nodata' }, () => {
  const { bullets, heard, shooter } = pond({ x: 0, y: -160, z: 0 })
  shooter.holding = ROCKET
  expect(bullets.fire(shooter, FLAT)).toBe(true)
  const sink = watch(
    () => bullets.update(STEP_SECONDS),
    () => {
      const round = bullets.live()[0]
      return round === undefined ? null : { x: round.x, y: round.y, z: round.z }
    },
    heard
  )
  // exe: water-one-handler-no-depth.md, 0x4A9EE0 — stopped where it touched,
  // on the water line (the sheet is at 0 here), with no speed left.
  expect(sink.at.y).toBeCloseTo(0, 6)
  // exe: 0x435FA8..0x435FE0 — 0x20 a frame (16 in this world), one frame at a
  // time, and nothing else moving it.
  expect(sink.depths).toEqual(DEPTHS)
  // exe: 0x437D3B, 0x435FF0 — 25 frames, and on the last it is finished.
  expect(sink.steps).toBe(SINK_STEPS)
  // exe: 0x4328C9 — the quiet branch: nothing announced from the douse to the
  // end, no blast and no sound.
  expect(sink.after).toEqual([])
  expect(heard.some((one) => one.kind === 'blasted')).toBe(false)
  expect(bullets.busy()).toBe(false)
})

test('R1: a grenade the water puts out does the same: 25 frames, 800 under the line', { tag: '@nodata' }, () => {
  const { lobs, heard, shooter } = pond({ x: 200, y: -300, z: 200 })
  shooter.holding = GRENADE
  expect(lobs.throwOne(shooter, DOWN, GAUGE_FULL)).toBe(true)
  const sink = watch(
    () => lobs.update(STEP_SECONDS),
    () => {
      const shot = lobs.all()[0]
      return shot === undefined ? null : { x: shot.x, y: shot.y, z: shot.z }
    },
    heard
  )
  // exe: water-one-handler-no-depth.md, 0x4A9EE0 — stopped where it touched,
  // on the line.
  expect(sink.at.y).toBeCloseTo(0, 6)
  // exe: 0x435FA8..0x435FE0 — 0x20 a frame for the 0x19 frames of 0x437D3B…
  expect(sink.depths).toEqual(DEPTHS)
  expect(sink.steps).toBe(SINK_STEPS)
  // exe: 0x4328C9 — …and gone with nothing: no blast, no sound.
  expect(sink.after).toEqual([])
  expect(heard.some((one) => one.kind === 'blasted')).toBe(false)
  expect(lobs.all()).toHaveLength(0)
})

test("the douse's own frame lowers it: 32..800 under the touch on frames 1..25, and the 26th ends it", { tag: '@nodata' }, () => {
  const body = { y: 0 }
  // exe: water-douse.md § Step by step — the contact pump douses before the
  // object walk updates (0x4A8955, then 0x4A895A), so the douse's frame, step
  // 1, already runs the sink arm: 32 under the touch, the count at 24.
  const sink = startSink(body)
  const heights = [body.y]
  let finished = false
  for (let frame = 2; frame <= 26; frame++) {
    finished = sinkFor(body, sink, FRAME_SECONDS)
    // exe: water-douse.md § Step by step — step 25 brings the count to 0 and
    // sets state 6 (0x435FF0); step 26 is the whole update, and the walk
    // destroys it (0x43614C, 0x4A8985..0x4A899F). Not a frame before.
    expect(finished).toBe(frame === 26)
    if (!finished) heights.push(body.y)
  }
  // exe: water-douse.md § Step by step, 0x435FC5 — 32 lower on each of
  // steps 1..25: 32, 64, … 800 under where it touched.
  expect(heights).toEqual(Array.from({ length: FRAMES }, (_, k) => fromExeY(32 * (k + 1))))
  // exe: water-one-handler-no-depth.md § The measurement that matters — 800
  // units under the line before it is finished.
  expect(body.y).toBe(fromExeY(800))
})
