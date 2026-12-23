// PHASE 002 (domain) — a bazooka's rocket over water: it is lifted onto the
// surface and skims, frame after frame while it still touches, flies gravity's
// arcs between, and is doused once a contact is under 150. #765.
//
// The source is `weapons/fire/bazooka-after-skim.md` of the disasm repo. Its
// script steps the same shots over flat water, the exe's own box test 0x40E6D0
// and response 0x414010 run under it, and its table § "Worked" is what the
// flights below must come to: none of the numbers is this code's own.

import { test, expect } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import type { BattleEvent } from '../src/lib/game/events'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Vec } from '../src/lib/game/orientedBox'
import { terrain } from './fixture'

const BAZOOKA = 29

/** One frame of a flight, speeds in the exe's units a frame and up positive. */
interface Frame {
  /** Its centre, up positive, and its speed along and up at the frame's end. */
  x: number
  height: number
  along: number
  up: number
  /** Its speed as the frame began. */
  before: { along: number; up: number }
  /** Its body's long axis, y up. */
  nose: Vec
  heard: BattleEvent['kind'][]
}

const perFrame = (speed: number): number => speed / fromExeSpeed(1)

/** Fire along +x from x −14000 over flat water, `height` over it, until it is spent. */
function flight(height: number, degrees: number, charge: number): { frames: Frame[]; shot: Lobbed } {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(
        () => 0,
        () => ({ type: TILE_WATER | 4 })
      ),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: 0, z: 0 }) },
      random: () => 0
    },
    (event) => void heard.push(event)
  )
  const shot = lobs.drop(BAZOOKA, { x: -14000, y: -height, z: 0 }, Math.PI / 2, Math.round((degrees * AIM_UNITS) / 360), charge)
  if (shot === null) throw new Error('the bazooka has no row')
  const frames: Frame[] = []
  while (lobs.live() > 0 && !shot.doused) {
    if (frames.length > 1000) throw new Error('it never ends')
    const before = { along: perFrame(shot.vx), up: perFrame(-shot.vy) }
    const from = heard.length
    lobs.update(FRAME_SECONDS)
    const [, long] = shot.axes
    frames.push({
      x: shot.x,
      height: -shot.y,
      along: perFrame(shot.vx),
      up: perFrame(-shot.vy),
      before,
      nose: { x: long.x, y: -long.y, z: long.z },
      heard: heard.slice(from).map((event) => event.kind)
    })
  }
  return { frames, shot }
}

const skimmed = (frame: Frame): boolean => frame.heard.includes('skimmed')
const skims = (frames: Frame[]): Frame[] => frames.filter(skimmed)

/** The note's table, `[height, degrees up]` and what each speed comes to: the
 * skims before the douse, or `'edge'`. */
const WORKED: { height: number; degrees: number; ends: [charge: number, speed: number, end: number | 'edge'][] }[] = [
  { height: 200, degrees: 0, ends: [[0x400, 125, 0], [0x500, 156, 5], [0x600, 187, 23]] },
  // "125: doused at the second" touch: one skim.
  { height: 400, degrees: -15, ends: [[0x400, 125, 1], [0x500, 156, 1], [0x600, 187, 17]] },
  { height: 100, degrees: 10, ends: [[0x400, 125, 0], [0x500, 156, 3], [0x600, 187, 21]] }
]
for (const row of WORKED) {
  for (const [charge, speed] of [[0x700, 218], [0x800, 250], [0xfff, 499]]) row.ends.push([charge, speed, 'edge'])
}

for (const { height, degrees, ends } of WORKED) {
  for (const [charge, speed, end] of ends) {
    const title = `R1, R3: ${speed} a frame from ${height} up at ${degrees} degrees ${end === 'edge' ? 'reaches the edge' : `is doused after ${end} skims`}`
    test(title, { tag: '@nodata' }, () => {
      // exe: weapons/fire/bazooka-after-skim.md § The next contact, "Worked"
      // (0x40E875..0x40E8C2, 0x437ED6..0x437F0B, the douse 0x437C8C).
      const { frames, shot } = flight(height, degrees, charge)
      const last = frames[frames.length - 1]
      expect(shot.doused).toBe(end !== 'edge')
      if (end === 'edge') {
        // …where it blows up as on land (0x43614C), its destructor run to the end.
        expect(last.heard).toEqual(['blasted', 'detonated'])
      } else {
        expect(skims(frames)).toHaveLength(end)
        // Under 150 in all it goes out: no blast (0x4328C9).
        expect(Math.hypot(last.before.along, last.before.up - 10)).toBeLessThan(150)
        expect(frames.flatMap((frame) => frame.heard)).not.toContain('blasted')
      }
      // "It cannot travel under the water": its centre is 30 to 71 over the
      // water at every contact of every flight (§ The box is lifted).
      for (const frame of skims(frames)) {
        expect(frame.height).toBeGreaterThan(30)
        expect(frame.height).toBeLessThan(71)
      }
    })
  }
}

test('R3: doused 4400 and 20700 on, as far as the water lets it', { tag: '@nodata' }, () => {
  // exe: bazooka-after-skim.md § The next contact, "Worked": from 200 up,
  // level, "doused 4400 on" at 156 and "doused 20700 on" at 187 (0x437C8C).
  for (const [charge, on] of [[0x500, 4400], [0x600, 20700]]) {
    const { frames } = flight(200, 0, charge)
    expect(Math.abs(frames[frames.length - 1].x + 14000 - on)).toBeLessThan(50)
  }
})

test('R1: still heading down after a skim, it touches again on the very next frame and is kicked again', { tag: '@nodata' }, () => {
  // exe: bazooka-after-skim.md § The next contact — at 250 a frame each hop
  // "starts with two contacts in two frames (the first leaves it just under 0
  // up)", then "about 55 up" (0x437ED6..0x437F0B). The first landing, out of
  // the shot's own fall and not a hop's, is left out.
  const { frames } = flight(200, 0, 0x800)
  const at = frames.flatMap((frame, i) => (skimmed(frame) ? [i] : []))
  const pairs = at.filter((i) => i > at[1] && at.includes(i + 1))
  expect(pairs.length).toBeGreaterThan(3)
  const [first] = pairs
  expect(frames[first].up).toBeLessThan(0)
  expect(frames[first].up).toBeGreaterThan(-10)
  expect(frames[first + 1].up).toBeGreaterThan(45)
  expect(frames[first + 1].up).toBeLessThan(65)
})

test('R2: each skim takes 1.5 to 4 off its travel, and nothing else does', { tag: '@nodata' }, () => {
  // exe: bazooka-after-skim.md § The next contact — "497 to 482 a frame over
  // five skims at full charge" (0x414010, the response's friction).
  const { frames } = flight(200, 0, 0xfff)
  const kept = skims(frames).map((frame) => frame.along)
  expect(kept).toHaveLength(5)
  expect(Math.round(kept[0])).toBe(497)
  expect(Math.round(kept[4])).toBe(482)
  for (const frame of skims(frames)) {
    const taken = frame.before.along - frame.along
    expect(taken).toBeGreaterThan(1.5)
    // "4" is the note's round number: its own five take 15 between them.
    expect(taken).toBeLessThan(4.5)
  }
  for (const frame of frames) if (!skimmed(frame)) expect(frame.along).toBeCloseTo(frame.before.along, 9)
})

test('R2: between skims it flies gravity\'s arc, nose first', { tag: '@nodata' }, () => {
  const { frames } = flight(200, 0, 0xfff)
  let last = { x: -14000, height: 200 }
  for (const frame of frames.slice(0, -1)) {
    // exe: 10 a frame (0x4166A0; weapons/fire/gravity.md), on a frame that touches nothing.
    if (!skimmed(frame)) expect(frame.up).toBeCloseTo(frame.before.up - 10, 6)
    // exe: 0x4361F2..0x436297 — its long axis along the frame's movement, each
    // coordinate a whole number, so within a unit in some 480 and the exe's
    // angles, 4096 to the turn.
    const moved = { x: frame.x - last.x, y: frame.height - last.height }
    const length = Math.hypot(moved.x, moved.y)
    expect((frame.nose.x * moved.x + frame.nose.y * moved.y) / length).toBeGreaterThan(0.99998)
    last = frame
  }
  // exe: bazooka-after-skim.md § The next contact — at full charge a hop is
  // "up to 500 high".
  const first = frames.findIndex(skimmed)
  const top = Math.max(...frames.slice(first, -1).map((frame) => frame.height))
  expect(top).toBeGreaterThan(100)
  expect(top).toBeLessThan(500)
})
