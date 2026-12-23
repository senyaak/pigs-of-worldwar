// PHASE 002 (domain) — a pig that burns in the swamp throws STREAMERS: effect
// 0x03 and its three to seven id-0x02 children, each a grey head thrown up and
// out under a heavy gravity with a short grey smoke trail behind it. Pure, no
// Electron.
//
// Every number is the disasm repo's `effects/streamers.md`, whose script
// `effects/streamers.py` checks the immediates against the exe and steps one
// child's thirty slots to its end; the timeline asserted here is that script's
// output.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { STREAMERS_EFFECT } from '../src/lib/game/effects'
import { MOTE_FLOOR, moteWidth } from '../src/lib/game/motes'
import { particleWidth } from '../src/lib/game/particleDraw'
import type { Random } from '../src/lib/game/random'
import {
  STREAMER_HEAD,
  STREAMER_SLOTS,
  STREAMER_TRAIL,
  advanceStreamer,
  streamerMotes,
  streamerSpent,
  streamerCount,
  throwStreamer
} from '../src/lib/game/streamers'
import type { Streamer } from '../src/lib/game/streamers'
import { moteSprite } from '../src/renderer/src/three/moteSprite'
import { carried } from './loneEffect'

/** A random stream that hands out `first` in order and `rest` after: the launch
 * rolls scripted, the jitter after them at 0.5, which is `rand() % 1024` = 512 and
 * so no nudge at all (`512·g >> 9 − g` = 0, 0x48A6D6). */
const scripted = (first: number[], rest = 0.5): Random => {
  const queue = [...first]
  return () => queue.shift() ?? rest
}

/** High enough that a head never reaches the floor in its fifty frames: the
 * fastest fall from an up of 200 is ~18300 exe units, and the floor is 5000 under
 * the exe's zero. */
const HIGH = { x: 1000, y: -20000, z: -2000 }

/** Effect 0x03's Init: the count, then each child in turn. */
const throwStreamers = (at: typeof HIGH, random: Random): Streamer[] =>
  Array.from({ length: streamerCount(random) }, () => throwStreamer(at, random))

const heads = (one: Streamer): number => streamerMotes(one).filter((m) => m.kind === STREAMER_HEAD).length

test('effect 0x03 throws three to seven children, each with its own launch', { tag: '@nodata' }, () => {
  // exe: effects/streamers.md, 0x48831D — `rand() % 5 + 3` children.
  expect(throwStreamers(HIGH, () => 0)).toHaveLength(3)
  expect(throwStreamers(HIGH, () => 0.999)).toHaveLength(7)

  // The draws in the exe's order: the count, then each child's dx, up, dz
  // (exe: effects/streamers.md § The random stream; 0x4882C1, 0x4882D6, 0x4882EC).
  const [first, second] = throwStreamers(HIGH, scripted([0, 0, 0, 0.999, 0.5, 0.25, 0.75, 0, 0, 0]))
  // exe: 0x4882C1..0x4882F9 — dx, dz = rand() % 800 − 400, up = rand() % 200 + 200.
  const launch = (one: Streamer): number[] => [one.lead.dx, one.lead.dy, one.lead.dz]
  expect(launch(first)).toEqual([-400, -200, 399])
  expect(launch(second)).toEqual([0, -250, 200])
  // exe: 0x48830A — three particles of type 6 at the effect's position, all on
  // the one launch; the rest of the thirty slots (effects/system.md) are dead.
  expect(first.slots).toHaveLength(STREAMER_SLOTS)
  const head = streamerMotes(first)
  expect(head).toHaveLength(3)
  for (const one of head) {
    expect(one.kind).toBe(STREAMER_HEAD)
    expect([one.x, one.y, one.z]).toEqual([HIGH.x, HIGH.y, HIGH.z])
    expect([one.dx, one.dy, one.dz]).toEqual(launch(first))
  }
})

test("the head's and the trail's particles are the setters' own", { tag: '@nodata' }, () => {
  // exe: effects/streamers.md § The particles — type 6 (setter 0x486CCD): size 4,
  // growth 0, age step 2, jitter 10, gravity 30, colour 0x4210, brightness 16.
  expect(STREAMER_HEAD).toEqual({
    type: 6,
    size: 4,
    growth: 0,
    ageStep: 2,
    jitter: 10,
    gravity: 30,
    colour: [16, 16, 16],
    brightness: 16
  })
  // …type 0x1E (setter 0x487043): size 4, growth 4, age step 7, jitter 40, no
  // gravity, colour [0x537DCC] = the child's [+0xD2] = 0x4210 (0x48830F,
  // 0x48AA87), brightness 12.
  expect(STREAMER_TRAIL).toEqual({
    type: 0x1e,
    size: 4,
    growth: 4,
    ageStep: 7,
    jitter: 40,
    gravity: 0,
    colour: [16, 16, 16],
    brightness: 12
  })
})

test("one child's life: the trail on steps 1 to 45, the head gone on 50, the last puff on 58", { tag: '@nodata' }, () => {
  const random = scripted([0, 0.5, 0.5, 0.5])
  const [child] = throwStreamers(HIGH, random)
  let laid = 0
  const refused: number[] = []
  let headsGone = 0
  let step = 0
  while (!streamerSpent(child)) {
    step++
    const trailing = child.lead.age < 0x5a
    advanceStreamer(child, random)
    // A puff laid this step has had one pass: age 7.
    const fresh = streamerMotes(child).filter((m) => m.kind === STREAMER_TRAIL && m.age === 7).length
    laid += fresh
    if (trailing) for (let n = fresh; n < 2; n++) refused.push(step)
    else expect(fresh, `no trail on step ${step}`).toBe(0)
    if (headsGone === 0 && heads(child) === 0) headsGone = step
    if (step === 1) {
      // exe: 0x48A9E3..0x48AAAF, the arm before the pass — on the first step both
      // puffs land on the point the child was thrown from (no jitter here).
      const puffs = streamerMotes(child).filter((m) => m.kind === STREAMER_TRAIL)
      expect(puffs.map((m) => [m.x, m.y, m.z])).toEqual([
        [HIGH.x, HIGH.y, HIGH.z],
        [HIGH.x, HIGH.y, HIGH.z]
      ])
    }
    expect(step).toBeLessThan(200)
  }
  // exe: effects/streamers.py — "trail made on steps 1..45: 81 puffs, 9 refused at
  // the 30-slot cap (steps 14, 15, 15, 29, 30, 30, 44, 45, 45)".
  expect(laid).toBe(81)
  expect(refused).toEqual([14, 15, 15, 29, 30, 30, 44, 45, 45])
  // exe: effects/streamers.py — "the three sparks retired on step 50; the child
  // finished on step 58".
  expect(headsGone).toBe(50)
  expect(step).toBe(58)
})

test('the head arcs over and falls: up first, then down by 30 a step', { tag: '@nodata' }, () => {
  const random = scripted([0, 0, 0, 0.5])
  const [child] = throwStreamers(HIGH, random)
  const ys: number[] = []
  for (let step = 0; step < 20; step++) {
    advanceStreamer(child, random)
    ys.push(child.lead.y)
  }
  // exe: 0x48A73E..0x48A756 — gravity before the move, `dy -= 30`, from an up of
  // 200: the head rises to 570 over its start (effects/streamers.py, "dy 200:
  // highest 570") and is falling past it after that. Y-down, so up is a smaller y.
  expect(Math.min(...ys)).toBeCloseTo(HIGH.y - 570)
  expect(ys[19]).toBeGreaterThan(HIGH.y)
  // …and sideways it keeps its launch: x went −400 a step (rand 0 → −400).
  expect(child.lead.x).toBe(HIGH.x - 400 * 20)
})

test('the floor at exe y −5000 retires the head and cuts the trail short', { tag: '@nodata' }, () => {
  // exe: 0x48A75A..0x48A762 — y under −5000 (0xEC78) sets the age to 100. In game
  // space that is a y past 5000.
  expect(MOTE_FLOOR).toBe(5000)
  // From a start at the exe's y = 0 with an up of 300 the head is under −5000 on
  // step 31 (exe: effects/streamers.py, "dy 300: … under -5000 on step 31").
  const random = scripted([0, 0.5, 0.5, 0.5])
  const [child] = throwStreamers({ x: 0, y: 0, z: 0 }, random)
  expect(child.lead.dy).toBe(-300)
  let step = 0
  let lastTrail = 0
  while (heads(child) > 0) {
    step++
    advanceStreamer(child, random)
    // A puff laid this step has had one pass: age 7.
    if (streamerMotes(child).some((m) => m.kind === STREAMER_TRAIL && m.age === 7)) lastTrail = step
  }
  expect(step).toBe(31)
  // The arm ran on step 31 before the pass took the head, and on step 32 particle 0
  // is at age 100: no more trail (exe: 0x48A9D8).
  expect(lastTrail).toBe(31)
  advanceStreamer(child, random)
  expect(streamerMotes(child).every((m) => m.age > 7)).toBe(true)
})

test('as drawn: a head is 40 across in the size law and a puff swells to 79', { tag: '@nodata' }, () => {
  const random = scripted([0, 0.5, 0.5, 0.5])
  const [child] = throwStreamers(HIGH, random)
  advanceStreamer(child, random)
  const head = streamerMotes(child).find((m) => m.kind === STREAMER_HEAD)
  const puff = streamerMotes(child).find((m) => m.kind === STREAMER_TRAIL)
  if (!head || !puff) throw new Error('the first step laid no head or no puff')
  // exe: effects/streamers.md § The picture, 0x489CCB..0x489D16 — size·10 +
  // growth·age/10: the head 40 throughout, a puff 40 growing to 79 by age 98 —
  // 4·98/10 is 39.2, and the draw's division by ten is a whole one, cut toward
  // zero (0x489CDA..0x489CF3, `effects/fire-rain-flame.md` § Particle type 0x1C).
  expect(moteWidth(head)).toBe(particleWidth(40))
  expect(moteWidth({ ...puff, age: 98 })).toBe(particleWidth(79))
  // exe: 0x489CD7..0x489CFE — a channel is c × brightness·(100 − age)/16 / 16: the
  // head 16·100/16 = 100 at birth, a puff 12·100/16 = 75, grey on every channel.
  expect(moteSprite({ ...head, age: 0 }).colour).toEqual([100 / 255, 100 / 255, 100 / 255])
  expect(moteSprite({ ...puff, age: 0 }).colour).toEqual([75 / 255, 75 / 255, 75 / 255])
  // …and it fades in a straight line to nothing at 100 (the remake carries the
  // fade on the opacity, three/particleLook.ts).
  expect(moteSprite({ ...head, age: 50 }).opacity).toBe(0.5)
})

test('the field runs effect 0x03 until its last child is finished', { tag: '@nodata' }, () => {
  const field = createEffectField(scripted([0, 0, 0, 0], 0.5))
  field.streamers(HIGH)
  // exe: effects/streamers.md — id 3, no parameter row ([+0xDC] = −1, 0x4881DC).
  expect(STREAMERS_EFFECT).toMatchObject({ id: 3, kind: -1 })
  expect(carried(field.all()).streamers).toHaveLength(3)
  for (let frame = 0; frame < 57; frame++) field.update(FRAME_SECONDS)
  expect(field.busy()).toBe(true)
  // exe: effects/streamers.py — every child is finished on step 58.
  field.update(FRAME_SECONDS)
  expect(field.busy()).toBe(false)
})
