// The mark over a projectile: which one wears which, and what it reads over
// time. Pure, no Electron.
//
// exe: weapons/fire/mark-over-projectile.md — the projectile's arm of the object
// draw, 0x45E110, prints "!" in state 3 (0x45E299) and `(fuse − timer) / 25 + 1`
// in state 1 (0x45E2D5..0x45E2EA), and nothing in any other state (0x45E290).

import { test, expect } from '@playwright/test'
import { NO_POSE } from '../src/lib/game/pose'

import { fromExeFrames } from '../src/lib/game/ballistics'
import { GAUGE_FULL, LAID_CHARGE } from '../src/lib/game/gauge'
import { lobOf } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { ARM_FRAMES, createMines } from '../src/lib/game/mines'
import { LAID_FUSE_FRAMES, MINE_FUSE_FRAMES, TrippedBy } from '../src/lib/game/trippedMine'
import { ObstacleField } from '../src/lib/game/obstacles'
import { MODEL_SCALE } from '../src/lib/game/scale'
import { TILE_MINE } from '../src/lib/formats/pmg'
import {
  FUSED_KINDS,
  MARK_LIFT,
  PARKED_MARK,
  countdownFigure,
  projectileMarks
} from '../src/lib/game/projectileMark'
import type { ProjectileMark } from '../src/lib/game/projectileMark'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { Random } from '../src/lib/game/random'
import { Group } from 'three'
import {
  MARK_PEN_RISE,
  MARK_SCREEN_LINES,
  createMarkArt,
  markCentre,
  markScale,
  markShift
} from '../src/renderer/src/three/projectileMarks'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

const GRENADE = 19
const BAZOOKA = 29
const TNT = 37
const MINE = 35
/** The engine's step (lib/game/engine.ts, STEP_SECONDS). */
const STEP = 1 / 60
/** One of the exe's frames, in seconds. */
const FRAME = fromExeFrames(1)

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 1,
    name: 'SAPPER',
    index: 0,
    health: 80,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 5,
    record: 5,
    gone: false,
    drop: null
  }) as unknown as Pig

/** Where every hand is: over the ground at the origin. */
const HAND = { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) }

/** A flat world with nothing in it, the jitter pinned by `random`. */
const world = (random: Random) => {
  const query = terrain(() => 0)
  const shared = { pigs: () => [], targets: [], present: () => true, training: false, query, pose: HAND, random }
  const mines = createMines({ ...shared, ...NO_SHELLS }, () => undefined)
  const obstacles = new ObstacleField([])
  return {
    mines,
    lobs: createLobs({ ...shared, obstacles, mines }, () => undefined)
  }
}

/** What one mark reads, step by step, as runs of the same text: what it read
 * and for how long. Null for a step with no mark. */
const runsOf = (
  step: () => readonly ProjectileMark[],
  live: () => boolean
): { text: string | null; seconds: number }[] => {
  const runs: { text: string | null; seconds: number }[] = []
  for (let i = 0; i < 60 * 30; i++) {
    const marks = step()
    // The step it went off on leaves nothing to read.
    if (!live()) break
    expect(marks.length, 'one mark at most').toBeLessThanOrEqual(1)
    const text = marks.length === 0 ? null : marks[0].text
    const last = runs[runs.length - 1]
    if (last && last.text === text) last.seconds += STEP
    else runs.push({ text, seconds: STEP })
  }
  return runs
}

/** A run lasts `frames` of the exe's, to within one step of the engine. */
const lasts = (seconds: number, frames: number): void => {
  expect(seconds).toBeGreaterThan(frames * FRAME - STEP - 1e-9)
  expect(seconds).toBeLessThan(frames * FRAME + STEP + 1e-9)
}

const thrown = (skill: number, random: Random) => {
  const { lobs, mines } = world(random)
  const pig = pigAt(0, 0)
  pig.holding = skill
  const put = skill === TNT ? lobs.plant(pig, LAID_CHARGE) : lobs.throwOne(pig, 512, GAUGE_FULL / 4)
  expect(put).toBe(true)
  return runsOf(
    () => {
      lobs.update(STEP)
      return projectileMarks(lobs.all(), mines.laid(), mines.at())
    },
    () => lobs.all().length > 0
  )
}

test('the figure is whole seconds of fuse left, plus one, never 0', { tag: '@nodata' }, () => {
  // exe: 0x45E2D5..0x45E2EA — `(fuse − timer) / 25 + 1`, a whole divide.
  expect(countdownFigure(fromExeFrames(150))).toBe(7)
  expect(countdownFigure(fromExeFrames(149))).toBe(6)
  expect(countdownFigure(fromExeFrames(125))).toBe(6)
  expect(countdownFigure(fromExeFrames(124))).toBe(5)
  expect(countdownFigure(fromExeFrames(1))).toBe(1)
  expect(countdownFigure(0)).toBe(1)
  // …and a part-frame left is the frame the exe's counter is still holding.
  expect(countdownFigure(fromExeFrames(149.5))).toBe(7)
})

test('R2: a thrown grenade reads 7 for one to eight frames, then 6 down to 1 a second each', { tag: '@nodata' }, () => {
  // exe: the grenade's row is fuse 150 under arming 3 (0x4C2030 + 24·40); the
  // fuse takes `rand() & 7` (0x43207A..0x432095), here pinned at 0 and at 7.
  expect(lobOf(GRENADE)).toMatchObject({ kind: 24, fuse: 150, arming: 3 })
  for (const [random, jitter] of [
    [() => 0, 0],
    [() => 0.999, 7]
  ] as const) {
    const runs = thrown(GRENADE, random)
    // State 0, the arming count, prints nothing (0x45E290).
    expect(runs[0].text).toBeNull()
    lasts(runs[0].seconds, 3)
    expect(runs.slice(1).map((one) => one.text)).toEqual(['7', '6', '5', '4', '3', '2', '1'])
    lasts(runs[1].seconds, jitter + 1)
    for (const run of runs.slice(2, 7)) lasts(run.seconds, 25)
    // …and it goes off after 1: the last frame the exe reads 0 + 1 on has no
    // step of its own here (the fuse's end is the remake's, lib/game/grenade.ts).
    lasts(runs[7].seconds, 24)
  }
})

test('R2: TNT reads 6 for a moment, then 5 down to 1', { tag: '@nodata' }, () => {
  // exe: TNT's row is fuse 125 under arming 50 (lib/game/grenade.ts, row 53).
  expect(lobOf(TNT)).toMatchObject({ kind: 53, fuse: 125, arming: 50 })
  const runs = thrown(TNT, () => 0.5)
  expect(runs[0].text).toBeNull()
  lasts(runs[0].seconds, 50)
  expect(runs.slice(1).map((one) => one.text)).toEqual(['6', '5', '4', '3', '2', '1'])
  // `rand() & 7` of 0.5 is 4: five frames of 6.
  lasts(runs[1].seconds, 5)
})

test('R2: a trodden mine reads 1 throughout its 12 to 19 frames', { tag: '@nodata' }, () => {
  // exe: rows 40/41, no arming, a 12-frame fuse plus `rand() & 7`
  // (lib/game/mines.ts) — straight into state 1 (0x43203C).
  expect(MINE_FUSE_FRAMES).toBe(12)
  expect(FUSED_KINDS.has(40) && FUSED_KINDS.has(41)).toBe(true)
  for (const random of [() => 0, () => 0.999]) {
    const query = terrain(
      () => 0,
      (x, z) => (x === 0 && z === 0 ? { type: TILE_MINE } : {})
    )
    const mines = createMines(
      { ...NO_SHELLS, pigs: () => [], targets: [], present: () => true, training: false, query, pose: NO_POSE, random },
      () => undefined
    )
    expect(mines.tread(256, 256, TrippedBy.Pig)).toBe(true)
    const runs = runsOf(
      () => {
        mines.update(STEP)
        return projectileMarks([], mines.laid(), mines.at())
      },
      () => mines.at().length > 0
    )
    // exe: weapons/tripped-mine.md — state 1 while the count is at most the
    // fuse (0x436A62), then one update in state 6 (0x436A6E), which prints
    // nothing (0x45E290), and the next one bursts it.
    expect(runs.map((one) => one.text)).toEqual(['1', null])
    lasts(runs[0].seconds, MINE_FUSE_FRAMES + (random() === 0 ? 0 : 7))
    lasts(runs[1].seconds, 1)
  }
})

test('R1: a laid mine wears a "!" from 25 frames after it is laid until it plants', { tag: '@nodata' }, () => {
  // exe: weapons/fire/mark-over-projectile.md — kinds 38/39 are state 3 once the
  // arming of 25 runs out (0x4369C6), and state 3 prints "!" (0x4D018C, 0x45E299).
  expect(ARM_FRAMES).toBe(25)
  expect(PARKED_MARK).toBe('!')
  const { mines } = world(() => 0)
  const sapper = pigAt(256, 256)
  expect(mines.lay(sapper, MINE)).toBe(true)
  const seen: (string | null)[] = []
  for (let i = 0; i < 120; i++) {
    const marks = projectileMarks([], mines.laid(), mines.at())
    seen.push(marks.length === 0 ? null : marks[0].text)
    mines.update(STEP)
  }
  const armed = seen.indexOf('!')
  lasts(armed * STEP, 25)
  expect(seen.slice(0, armed).every((one) => one === null)).toBe(true)
  expect(seen.slice(armed).every((one) => one === '!')).toBe(true)
  // The mark is over the mine, a laid one being still: no lob to follow.
  const [mark] = projectileMarks([], mines.laid(), mines.at())
  expect(mark).toMatchObject({ lob: null, x: mines.laid()[0].x, z: mines.laid()[0].z })
  // …and it plants at the turn's end: nothing left to wear one (nobody is
  // within 512 of it, so the plant is not refused).
  mines.bedAll()
  expect(projectileMarks([], mines.laid(), mines.at())).toEqual([])
})

test('R1: a mine the other side laid wears its "!" as well', { tag: '@nodata' }, () => {
  // exe: weapons/laid-mine-draw.md, 0x45E110 — not one instruction of the draw
  // reads a team, a class, the pig on turn or the viewer.
  const { mines } = world(() => 0)
  const ours = pigAt(256, 256)
  const theirs = { ...pigAt(2560, 2560), id: 2, index: 1, pigClass: 0, record: 0 } as Pig
  expect(mines.lay(ours, MINE)).toBe(true)
  expect(mines.lay(theirs, MINE)).toBe(true)
  for (let i = 0; i < 60 * 2; i++) mines.update(STEP)
  expect(projectileMarks([], mines.laid(), mines.at()).map((one) => one.text)).toEqual(['!', '!'])
})

test('a laid mine refused its tile reads 2 for one to eight frames, then 1', { tag: '@nodata' }, () => {
  // exe: the plant pass's refusal sets state 1 with the timer zeroed (0x43759D,
  // 0x4375A7) under the row's fuse of 25 (lib/game/mines.ts, LAID_FUSE_FRAMES).
  expect(LAID_FUSE_FRAMES).toBe(25)
  const query = terrain(() => 0)
  const sapper = pigAt(256, 256)
  const mines = createMines(
    { ...NO_SHELLS, pigs: () => [sapper], targets: [], present: () => true, training: false, query, pose: NO_POSE, random: () => 0.999 },
    () => undefined
  )
  expect(mines.lay(sapper, MINE)).toBe(true)
  // The layer stands on it: refused.
  mines.bedAll()
  const runs = runsOf(
    () => {
      mines.update(STEP)
      return projectileMarks([], mines.laid(), mines.at())
    },
    () => mines.at().length > 0
  )
  // …and nothing on its one frame of state 6 before the blast (0x436A6E).
  expect(runs.map((one) => one.text)).toEqual(['2', '1', null])
  lasts(runs[0].seconds, 8)
})

test('R3: a bullet, a bazooka rocket and a contact shell carry no mark', { tag: '@nodata' }, () => {
  // exe: a contact round sits in state 2 and a rocket in 4 (the note's § Which
  // projectiles are in state 1 or state 3), and 0x45E290 sends every state but
  // 1 and 3 past the text. The bazooka is kind 10, the mortar 42.
  for (const skill of [BAZOOKA, 28]) {
    const row = lobOf(skill)
    expect(row?.contact, `skill ${skill} is a contact round`).toBe(true)
    expect(FUSED_KINDS.has(row?.kind ?? -1)).toBe(false)
    const { lobs, mines } = world(() => 0)
    const pig = pigAt(0, 0)
    pig.holding = skill
    expect(lobs.throwOne(pig, 512, GAUGE_FULL)).toBe(true)
    for (let i = 0; i < 60 && lobs.all().length > 0; i++) {
      lobs.update(STEP)
      expect(projectileMarks(lobs.all(), mines.laid(), mines.at())).toEqual([])
    }
  }
  // A BULLET is not a lob in this engine (lib/game/bullets.ts): `projectileMarks`
  // takes the lobs and the mines and nothing else, so no bullet ever wears one.
})

/** Where the scene hangs each lob's mark, a FRAME at a time, as the exe draws it
 * (0x44E290 after the world step, weapons/fire/grenade-centre.md § Against the
 * last drawn frame): the anchor's height
 * over flat ground at 0, in game units, from the lob as the engine flies it. */
const anchorsOver = (skill: number): number[] => {
  const { lobs, mines } = world(() => 0)
  const pig = pigAt(0, 0)
  pig.holding = skill
  const put = skill === TNT ? lobs.plant(pig, LAID_CHARGE) : lobs.throwOne(pig, 512, GAUGE_FULL / 4)
  expect(put).toBe(true)
  const art = createMarkArt(new Group(), (text) => ({ width: widthOf(text), height: 24 }) as HTMLCanvasElement)
  const heights: number[] = []
  for (let i = 0; i < 25 * 30; i++) {
    lobs.update(FRAME)
    if (lobs.all().length === 0) break
    art.draw(projectileMarks(lobs.all(), mines.laid(), mines.at()), (mark) => ({ x: mark.x, y: mark.y, z: mark.z }))
    // Game space is y-down: a height over the ground at 0 is −y.
    for (const one of art.drawn()) heights.push(-one.at.y)
  }
  art.dispose()
  return heights
}

test("R2 (#678): a lying grenade's countdown hangs over its body's centre, not over the ground", { tag: '@nodata' }, () => {
  // exe: weapons/fire/mark-over-projectile.md, 0x45E2CE, 0x45E324 — 100 over the
  // body's position, the point the model is drawn at; and a grenade lying on
  // flat ground has that point 63 to 70.27 over it (weapons/fire/grenade-centre.md
  // § Where the centre stands). Both are in the ground's own unit: "an anchor
  // 100 up is 100 up" (terrain/height.md § In the remake). The last second of
  // its fuse, lying.
  const lying = anchorsOver(GRENADE).slice(-25)
  expect(lying).toHaveLength(25)
  expect(Math.min(...lying)).toBeGreaterThanOrEqual(63 + 100 - 1e-9)
  expect(Math.max(...lying)).toBeLessThanOrEqual(70.3 + 100)
})

test("R2 (#678): a laid TNT's countdown hangs over its box's centre", { tag: '@nodata' }, () => {
  // exe: the same 100 (0x45E2CE, 0x45E324) over a body whose centre is half its
  // box's height, 64, over the ground it lies on (weapons/laid-charge-rest.md
  // § Born with its box in the ground, 0x4322A2), both in the ground's own unit
  // (terrain/height.md § In the remake).
  const lying = anchorsOver(TNT)
  expect(lying.length).toBeGreaterThan(0)
  for (const height of lying) {
    expect(height).toBeCloseTo(64 + 100, 9)
    // …so clear of the stick itself: measured, `WE_TNT2` runs y −154..143 of
    // the file (docs/facts/weapons/projectile-models.md), drawn at half size
    // and stood on its lowest corner (three/lobSeat.ts). Under its top the
    // stick hides the figure (#1515).
    expect(height).toBeGreaterThan((154 + 143) * MODEL_SCALE)
  }
})

test("the mark is anchored 100 units over the projectile's centre", { tag: '@nodata' }, () => {
  // exe: `y + 100` (0x45E2CE, 0x45E324) into the anchor (0x430E90) — a height,
  // in the ground's own unit (terrain/height.md § In the remake); up is a
  // smaller y in game space, which the scene subtracts (three/projectileMarks.ts).
  expect(MARK_LIFT).toBe(100)
})

test('R4: a glyph is 24 lines of 480 tall near or far, and under any zoom', { tag: '@nodata' }, () => {
  // exe: weapons/fire/mark-over-projectile.md, afDrawText's projected arm — the
  // glyph is built in screen pixels and nothing in the loop reads the depth;
  // SMALL's 12 stretched to 24, the "!" 4 wide.
  expect(MARK_SCREEN_LINES).toBe(480)
  for (const focal of [1, 1.7320508, 4.5]) {
    // What lands on the screen is `scale × focal` of its two NDC units.
    const tall = (markScale(24, focal) * focal) / 2
    const wide = (markScale(4, focal) * focal) / 2
    expect(tall).toBeCloseTo(24 / 480, 9)
    expect(wide).toBeCloseTo(4 / 480, 9)
  }
  // …its top edge 8 lines above the anchor's projection (dll 0x1000DE2C) and its
  // left edge on it.
  expect(MARK_PEN_RISE).toBe(8)
  expect(markCentre(24)).toEqual({ x: 0, y: 1 - 8 / 24 })
})

/** SMALL's widths, in lines of the 480-line screen — measured: the note's script
 * weapons/fire/mark-over-projectile.py reads FEText/SMALL.tab. */
const SMALL_WIDTHS: ReadonlyMap<string, number> = new Map([
  ['!', 4],
  ['1', 5],
  ['2', 7],
  ['3', 7],
  ['4', 8],
  ['5', 8],
  ['6', 8],
  ['7', 7]
])

const widthOf = (text: string): number => {
  const width = SMALL_WIDTHS.get(text)
  if (width === undefined) throw new Error(`no measured width for ${text}`)
  return width
}

test('R1: the anchor moves half its glyph\'s width along world −x', { tag: '@nodata' }, () => {
  // exe: weapons/fire/mark-over-projectile.md § Where the anchor is, 0x43103E..
  // 0x431054 on the world x 0x431B5A put there — w/2 world units, a whole
  // divide (0x43104B..0x43104E); horizontal exe units are the remake's
  // (lib/game/terrain.ts). The "!" (4 wide): 2.
  expect(markShift(widthOf('!'))).toBe(2)
  // A digit, 5 to 8 wide: 2 to 4. The odd widths lose their half.
  expect(markShift(widthOf('1'))).toBe(2)
  expect(markShift(widthOf('7'))).toBe(3)
  expect(markShift(widthOf('4'))).toBe(4)
})

test('R1: the scene hangs each mark from its shifted anchor', { tag: '@nodata' }, () => {
  const root = new Group()
  // A lettering of the measured size; the scene reads only its width and height.
  const art = createMarkArt(root, (text) => ({ width: widthOf(text), height: 24 }) as HTMLCanvasElement)
  const over = (x: number, z: number, text: string): ProjectileMark => ({ lob: null, x, y: -30, z, up: 0, text })
  art.draw([over(1000, 2000, '!'), over(-500, 700, '3')], (mark) => ({ x: mark.x, y: mark.y, z: mark.z }))
  // exe: weapons/fire/mark-over-projectile.md, 0x431B5A / 0x431115 — the point
  // 100 units over the projectile's centre (0x45E2CE), 2 along −x under a "!"
  // and 3 under a "3" (7 wide); y and z untouched.
  expect(art.drawn()).toEqual([
    { text: '!', at: { x: 998, y: -30 - MARK_LIFT, z: 2000 } },
    { text: '3', at: { x: -503, y: -30 - MARK_LIFT, z: 700 } }
  ])
  // …and the sprite stands there, not only the record of it.
  expect(root.children.map((one) => one.position.toArray())).toEqual([
    [998, -30 - MARK_LIFT, 2000],
    [-503, -30 - MARK_LIFT, 700]
  ])
  art.dispose()
})
