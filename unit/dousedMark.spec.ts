// What hangs over a projectile the water has put out, step by step of its sink:
// a lob's figure as it stood at the douse (#790) and a MINE SHELL mine's "!".
// Pure, no Electron: real lobs over real mines, on a flat world of water.
//
// exe: `weapons/fire/water-douse.md` § While it sinks and
// `weapons/mine-shell-child-doused.md` § What is drawn over it. The sink is the
// update's first arm and returns ahead of the timer and the state switch
// (0x435F8E..0x435FF0), so the state and the timer stand as the last update
// before the douse left them, and the draw reads those two alone (0x45E281,
// 0x45E2D5).

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { FUSE_TAIL, MINE_LAYER, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import { MARK_LIFT, PARKED_MARK, projectileMarks } from '../src/lib/game/projectileMark'
import { HEIGHT_SCALE } from '../src/lib/game/terrain'
import { gridRecords, lowestElevation } from '../src/lib/game/waterGrid'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain, terrainBlocks } from './fixture'
import { NO_SHELLS } from './mineWorld'

const GRENADE = 19

/** exe: 0x437D3B — the douse sets the sink's count to 0x19. */
const SINK_COUNT = 25
/** exe: 0x435FCA — 0x20 lower a step. */
const SINK_DROP = 32

const world = () => {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const query = terrain(
    () => 0,
    () => ({ type: TILE_WATER | 4 })
  )
  const shared = { pigs: () => [], targets: [], present: () => true, training: false, query, random: () => 0 }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const lobs = createLobs({ ...shared, pose: NO_POSE, obstacles: new ObstacleField([]), mines }, emit)
  return { lobs, heard, marks: () => projectileMarks(lobs.all(), mines.laid(), mines.at()) }
}

type World = ReturnType<typeof world>

/** The one mark's text, or null for none. */
const textOf = ({ marks }: World): string | null => {
  const all = marks()
  expect(all.length).toBeLessThanOrEqual(1)
  return all.length === 0 ? null : all[0].text
}

/** The height of the one mark's anchor over the water, up positive. */
const anchorOf = ({ marks }: World): number => {
  const [mark] = marks()
  return -(mark.y - mark.up - MARK_LIFT)
}

interface Fall {
  one: World
  shot: Lobbed
  /** The frame it was doused at the end of, counted from its birth. */
  frame: number
  /** What the last picture before that one had over it. */
  before: string | null
}

/** `skill` let go from no hand `up` over the water, and run to its douse in the
 * exe's frames. `burns`, in frames from its birth to its fuse's last count,
 * stands in for its row's. */
const fall = (skill: number, up: number, burns?: number): Fall => {
  const one = world()
  const shot = one.lobs.drop(skill, { x: 0, y: -up, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} has no row`)
  if (burns !== undefined) shot.fuse = fromExeFrames(burns + FUSE_TAIL)
  for (let frame = 1; frame < 200; frame++) {
    const before = textOf(one)
    one.lobs.update(FRAME_SECONDS)
    if (shot.sink !== null) return { one, shot, frame, before }
  }
  throw new Error('it never reached the water')
}

/** What is over it from the douse's own picture on, one a frame, until it is
 * gone. */
const sinkOf = ({ one, shot }: Fall): (string | null)[] => {
  const read: (string | null)[] = []
  while (one.lobs.all().includes(shot)) {
    read.push(textOf(one))
    one.lobs.update(FRAME_SECONDS)
    if (read.length > 100) throw new Error('it never went')
  }
  return read
}

/** One text through the 24 steps the count is above nought, then the 25th
 * step's picture with nothing; the 26th step deletes it. */
const sinking = (text: string | null): (string | null)[] => [...Array<string | null>(SINK_COUNT - 1).fill(text), null]

/** Born this high with no speed a grenade meets the water in its 61st frame:
 * 10·n(n−1)/2 is 17,700 after 60 and 18,300 after 61 (`p += v`, then
 * `v −= 10`; 0x410F0A, 0x410F12). */
const SIXTY_ONE_FRAMES = 18_000

test('R1, R3 (#790): a grenade of fuse 153 doused at timer 60 shows 4 for 24 pictures, none on the 25th, and is gone on the 26th', { tag: '@nodata' }, () => {
  const fallen = fall(GRENADE, SIXTY_ONE_FRAMES, 153)
  // The contact comes ahead of the update in a frame, so 60 updates have
  // counted (0x4A8955, then 0x4A895A).
  expect(fallen.frame).toBe(61)
  // exe: 0x45E2D5..0x45E2EA — (153 − 60) / 25 + 1.
  expect(fallen.before).toBe('4')
  // exe: 0x435FA1, 0x435FF0 — the douse's own frame leaves the count at 24 and
  // is the first picture; the 25th step leaves 0 and state 6, whose picture has
  // no figure; 0x43614C, the 26th deletes it.
  expect(sinkOf(fallen)).toEqual(sinking('4'))
})

for (const [left, figure] of [
  [75, '4'],
  [74, '3'],
  [25, '2'],
  [24, '1']
] as const) {
  test(`R1 (#790): doused with ${left} frames left it stands at ${figure}`, { tag: '@nodata' }, () => {
    // exe: 0x45E2D5..0x45E2EA — 75 and 25 left read one more than 74 and 24,
    // and nothing counts them on from the douse (0x435F8E..0x435FEA).
    const fallen = fall(GRENADE, SIXTY_ONE_FRAMES, 60 + left)
    expect(fallen.before).toBe(figure)
    expect(sinkOf(fallen)).toEqual(sinking(figure))
  })
}

test('R1 (#790): the figure goes down with the lob, 32 a frame', { tag: '@nodata' }, () => {
  const { one, shot } = fall(GRENADE, SIXTY_ONE_FRAMES)
  // exe: 0x45E2CE — 100 over the body, 0x435FCA — which goes 0x20 lower a step.
  const first = anchorOf(one)
  for (let step = 1; step < SINK_COUNT - 1; step++) {
    one.lobs.update(FRAME_SECONDS)
    expect(shot.sink).not.toBeNull()
    expect(anchorOf(one)).toBeCloseTo(first - SINK_DROP * step, 9)
  }
})

test('R1 (#790): on the battle\'s own steps the figure stands the same 24 frames', { tag: '@nodata' }, () => {
  const one = world()
  const shot = one.lobs.drop(GRENADE, { x: 0, y: -SIXTY_ONE_FRAMES, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error('a grenade has a row')
  let before: string | null = null
  while (shot.sink === null) {
    before = textOf(one)
    one.lobs.update(STEP_SECONDS)
  }
  // exe: the row's arming 3 and fuse 150 (0x4C2030 + 24·40), 60 frames on:
  // 93 / 25 + 1.
  expect(before).toBe('4')
  let shown = 0
  while (one.lobs.all().includes(shot)) {
    const text = textOf(one)
    if (text !== null) {
      expect(text).toBe('4')
      shown++
    }
    one.lobs.update(STEP_SECONDS)
  }
  // From the douse's picture to the 25th step's: 24 frames, to a battle step.
  expect(Math.abs(shown * STEP_SECONDS - (SINK_COUNT - 1) * FRAME_SECONDS)).toBeLessThanOrEqual(STEP_SECONDS + 1e-9)
})

test('R2 (#790): a lob doused before its arming count is over shows no figure at any step', { tag: '@nodata' }, () => {
  // exe: 0x45E281..0x45E290 — state 0 prints nothing, and the sink never leaves
  // it (0x435F8E..0x435FEA). The grenade's arming is 3 (0x4C2030 + 24·40).
  expect(lobOf(GRENADE)?.arming).toBe(3)
  const frames = new Set<number>()
  for (let up = 0; up <= 120; up += 5) {
    const fallen = fall(GRENADE, up)
    frames.add(fallen.frame)
    // Of its fuse 150 the first frame reads 7, the next ones 6 (0x45E2D5).
    const text = fallen.frame <= 3 ? null : fallen.frame === 4 ? '7' : '6'
    expect(fallen.before, `from ${up}, in frame ${fallen.frame}`).toBe(text)
    expect(sinkOf(fallen), `from ${up}, in frame ${fallen.frame}`).toEqual(sinking(text))
  }
  expect([...frames]).toEqual(expect.arrayContaining([3, 4]))
})

test('R4, R5 (#790): a MINE SHELL mine sinks bare when the water has it by its 25th frame, under its "!" from the 26th', { tag: '@nodata' }, () => {
  // exe: weapons/mine-shell-child-doused.md § When a child is in state 3 at its
  // douse — the "!" from its 26th update on (0x436961, 0x43699D..0x4369C6).
  const frames = new Set<number>()
  for (let up = 2500; up <= 3700; up += 50) {
    const fallen = fall(MINE_LAYER, up)
    const { one, frame } = fallen
    frames.add(frame)
    const text = frame <= 25 ? null : PARKED_MARK
    // exe: 0x45E299, 0x4D018C — the bare "!", with nothing read off the timer,
    // so never a number; 0x435FF0 — gone with the 25th step.
    expect(sinkOf(fallen), `from ${up}, in frame ${frame}`).toEqual(sinking(text))
    // exe: 0x437CCE — the one splash; 0x4328C9 — and it goes with no blast.
    const count = (kind: BattleEvent['kind']): number => one.heard.filter((event) => event.kind === kind).length
    expect(count('splashed')).toBe(1)
    expect(count('blasted')).toBe(0)
    // exe: 0x43699D..0x4369C6 — the click is state 3's: none for the bare one.
    expect(count('mineArmed')).toBe(text === null ? 0 : 1)
  }
  expect([...frames]).toEqual(expect.arrayContaining([25, 26]))
})

for (const [over, mine, grenade] of [
  // exe: weapons/mine-shell-child-doused.md § What hides it, the table: the
  // water over the grid's inside, and the sink step the "!" first lies under it.
  [256, 13, 14],
  [320, 15, 16],
  [384, 17, 18],
  // …CAMP's raised channel.
  [1408, null, null]
] as const) {
  test(`R6 (#790): ${over} over the water grid the mark goes under it on step ${mine ?? 'none'}`, { tag: '@nodata' }, () => {
    // exe: dll 0x1000B39B..0x1000B3A7 — the grid's inside is 256 under the
    // map's lowest vertex; `over` puts the water's own tile over that.
    const blocks = terrainBlocks((x, z) => (x === -16384 && z === -16384 ? -(over - 256) : 0))
    const lowest = lowestElevation(blocks)
    expect(lowest).toBeCloseTo(-(over - 256), 9)
    expect(HEIGHT_SCALE).toBeGreaterThan(0)
    const grid = Math.min(...gridRecords(lowest, 0).elevation)
    expect(grid).toBeCloseTo(-over, 9)
    /** The first step whose mark's anchor is under the grid. */
    const under = ({ one }: Fall): number | null => {
      for (let step = 1; step < SINK_COUNT; step++) {
        if (anchorOf(one) < grid) return step
        one.lobs.update(FRAME_SECONDS)
      }
      return null
    }
    expect(under(fall(MINE_LAYER, 3500))).toBe(mine)
    // …and a grenade's figure, its ball's centre 63 over where it touched
    // (weapons/fire/grenade-centre.md), a step later.
    expect(under(fall(GRENADE, SIXTY_ONE_FRAMES))).toBe(grenade)
  })
}
