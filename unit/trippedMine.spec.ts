// A MINE GOING OFF, from what set it off to its blast (`weapons/tripped-mine.md`,
// lib/game/trippedMine.ts): at once and on the ground for a round, seated and on
// a fuse for a pig, under the water for a pig on a wet tile, and with four
// sub-shells for an anti-personnel one.
//
// Every figure below is the exe's, with its address beside it.

import { test, expect } from '@playwright/test'

import { TILE_MINE, TILE_WATER, SLIP_AP_MINE } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { SUB_SHELL } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import type { Mines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { projectileMarks } from '../src/lib/game/projectileMark'
import { yawOfHeading } from '../src/lib/game/targeting'
import { TerrainQuery, toExeY } from '../src/lib/game/terrain'
import { TrippedBy } from '../src/lib/game/trippedMine'
import { SINK_FRAMES } from '../src/lib/game/waterSink'
import { terrain, terrainBlocks } from './fixture'

/** The battle's own step (lib/game/engine.ts). */
const STEP = 1 / 60
/** The mine's tile: its low corner is (0, 0), its centre (256, 256). */
const CENTRE = 256
/** The ground there, up. */
const GROUND = 100
const GRENADE = 19
const AP_MINE = 36
const DOWN = -1024

const pigAt = (x: number, z: number, pigClass: number, heading = 0): Pig =>
  ({
    id: 1,
    name: 'NOBBY',
    index: 0,
    health: 80,
    carrying: [],
    holding: null,
    position: { x, y: -GROUND, z },
    body: NO_BODY,
    heading,
    pigClass,
    record: pigClass,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Field {
  mines: Mines
  lobs: ReturnType<typeof createLobs>
  heard: BattleEvent[]
}

const field = (
  options: { type?: number; antiPersonnel?: boolean; pigs?: Pig[]; roll?: number; hand?: Point; wet?: (x: number, z: number) => boolean } = {}
): Field => {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const at = (x: number, z: number) =>
    x === 0 && z === 0 ? { type: options.type ?? TILE_MINE, slip: options.antiPersonnel === true ? SLIP_AP_MINE : 0 } : {}
  const query = options.wet === undefined ? terrain(() => GROUND, at) : new TerrainQuery(terrainBlocks(() => GROUND, at), { wet: options.wet, watery: options.wet })
  const pigs = options.pigs ?? []
  const shared = {
    pigs: () => pigs,
    targets: [],
    present: () => true,
    training: false,
    query,
    pose: options.hand === undefined ? NO_POSE : { boneToWorld: () => options.hand ?? null },
    random: () => options.roll ?? 0
  }
  const mines: Mines = createMines(
    { ...shared, side: () => pigs, drop: (skill, from, heading, aim, charge) => lobs.drop(skill, from, heading, aim, charge) },
    emit
  )
  const lobs = createLobs({ ...shared, obstacles: new ObstacleField([]), mines }, emit)
  return { mines, lobs, heard }
}

/** A tile of deep-water type under the mine's bit. */
const WET_MINE = TILE_MINE | TILE_WATER | 4

/** Where each blast went off, the exe's height up from nought. */
const blasts = (heard: readonly BattleEvent[]): { x: number; up: number; z: number }[] =>
  heard.flatMap((one) => (one.kind === 'blasted' ? [{ x: one.at.x, up: -toExeY(one.at.y), z: one.at.z }] : []))

/** The exe's frame each step of the battle falls in, the one of the trip being
 * 1, run until something is true. */
const framesUntil = (mines: Mines, done: () => boolean): number => {
  for (let i = 0; i < 600; i++) {
    mines.update(STEP)
    if (done()) return Math.floor((i + 1) * STEP / FRAME_SECONDS + 1e-6) + 1
  }
  return Number.NaN
}

test('R1: a mine a grenade lands on blows in the same step, on the ground at the tile\'s middle', { tag: '@nodata' }, () => {
  const { mines, lobs, heard } = field({ roll: 0.5, hand: { x: 200, y: -600, z: 200 } })
  const thrower = { ...pigAt(200, 200, 0), holding: GRENADE } as Pig
  expect(lobs.throwOne(thrower, DOWN, GAUGE_FULL)).toBe(true)
  let trippedAt = -1
  for (let i = 0; i < 60 && trippedAt < 0; i++) {
    lobs.update(STEP)
    mines.update(STEP)
    if (heard.some((one) => one.kind === 'mineTripped')) trippedAt = i
    // exe: 0x437BE4 — the round's handler puts the newborn straight in state 6
    // (0x435E7B), and the same world update ends it (0x43614C, 0x4A8985).
    expect(blasts(heard).length).toBe(trippedAt < 0 ? 0 : 1)
  }
  expect(trippedAt).toBeGreaterThan(0)
  expect(mines.live()).toBe(0)
  // exe: 0x437AA8 — born with its CENTRE on the ground at the tile's middle, and
  // never seated, so the blast is on the ground and not 32 over it.
  expect(blasts(heard)).toEqual([{ x: CENTRE, up: toExeY(GROUND), z: CENTRE }])
})

test('R1: a round\'s mine wears no countdown, and a wet tile does not stop it', { tag: '@nodata' }, () => {
  const { mines, heard } = field({ type: WET_MINE })
  expect(mines.tread(200, 200, TrippedBy.Round)).toBe(true)
  // exe: 0x45E290 — state 6 prints nothing.
  expect(projectileMarks([], [], mines.at())).toEqual([])
  mines.update(STEP)
  // exe: weapons/tripped-mine.md § Set off by a projectile — it never touches
  // anything, so the water test (0x437BED) is never run for it.
  expect(blasts(heard)).toHaveLength(1)
  expect(heard.some((one) => one.kind === 'doused')).toBe(false)
})

test('R2: a mine a pig sets off lies 32 over the ground for 13 to 21 frames, then blows there', { tag: '@nodata' }, () => {
  for (const [roll, fuse] of [
    [0, 12],
    [0.999, 19]
  ]) {
    const { mines, heard } = field({ roll })
    expect(mines.tread(200, 200, TrippedBy.Pig)).toBe(true)
    // exe: 0x437FC0..0x438048 — its first step, the world update after its
    // birth, seats it with its box's bottom on the ground. (An update of no
    // time at all runs the one that comes in the step it is born in.)
    mines.update(0)
    mines.update(FRAME_SECONDS)
    expect(mines.at()[0]).toMatchObject({ x: CENTRE, y: -GROUND, z: CENTRE, sink: null })
    expect(blasts(heard)).toEqual([])
    // exe: 0x436A62..0x436A6E, 0x43614C — the fuse + 2 updates, the first of
    // them in the world update it is born in: that is 13 to 20 frames after the
    // trip, and 21 for one born late in it.
    let updates = 2
    while (mines.live() > 0 && updates < 60) {
      mines.update(FRAME_SECONDS)
      if (mines.live() > 0) updates++
    }
    expect(updates).toBe(fuse + 1)
    // exe: 0x432862..0x4328A8 — on its centre, 32 of the exe's over the ground.
    expect(blasts(heard)).toEqual([{ x: CENTRE, up: toExeY(GROUND) + 32, z: CENTRE }])
  }
})

test('R2: the fuse is the exe\'s frames at the battle\'s own step', { tag: '@nodata' }, () => {
  const { mines, heard } = field({ roll: 0 })
  mines.tread(200, 200, TrippedBy.Pig)
  // exe: 12 + 2 updates, the first in the trip's own frame: the 14th frame.
  expect(framesUntil(mines, () => blasts(heard).length > 0)).toBe(14)
})

test('R2: where the tile\'s middle is wet it sinks, with no blast and no fuse', { tag: '@nodata' }, () => {
  const { mines, heard } = field({ type: WET_MINE })
  expect(mines.tread(200, 200, TrippedBy.Pig)).toBe(true)
  mines.update(0)
  expect(heard.some((one) => one.kind === 'doused')).toBe(false)
  // exe: 0x437CCE — the first contact, on its second update's step, puts it
  // out where it was born, its centre on the ground, with the rings and the hiss
  // there (0x437D26, 0x437CEE)…
  mines.update(FRAME_SECONDS)
  const doused = heard.flatMap((one) => (one.kind === 'doused' ? [one.at] : []))
  expect(doused).toEqual([{ x: CENTRE, y: -GROUND, z: CENTRE }])
  // …and it plays nothing of the water contact's own.
  expect(heard.some((one) => one.kind === 'splashed')).toBe(false)
  // exe: 0x435FCA — 32 down a frame, the douse's own included, 25 of them
  // (0x437D3B), and the turn waits for it all the way (0x435F97).
  const { y } = mines.at()[0]
  mines.update(FRAME_SECONDS)
  expect(toExeY(mines.at()[0].y - y)).toBe(32)
  // exe: 0x45E290 asks for state 1 alone, which it is in till the sink runs out.
  expect(projectileMarks([], [], mines.at()).map((one) => one.text)).toEqual(['1'])
  for (let left = SINK_FRAMES - 2; left > 0; left--) mines.update(FRAME_SECONDS)
  expect(mines.live()).toBe(1)
  expect(projectileMarks([], [], mines.at())).toEqual([])
  // exe: 0x4328C1 → 0x4357F9 — the destructor finds it doused and skips the
  // blast.
  mines.update(FRAME_SECONDS)
  expect(mines.live()).toBe(0)
  expect(blasts(heard)).toEqual([])
})

test('R2: it is the tile\'s MIDDLE that is asked, not the foot', { tag: '@nodata' }, () => {
  // exe: 0x437C74 — `IsInWater` at the body's own x and z, and the body was born
  // at the tile's middle.
  const dryMiddle = field({ type: WET_MINE, wet: (x) => x < 200 })
  expect(dryMiddle.mines.wet(100, 100)).toBe(true)
  dryMiddle.mines.tread(100, 100, TrippedBy.Pig)
  dryMiddle.mines.update(1)
  expect(blasts(dryMiddle.heard)).toHaveLength(1)
  const wetMiddle = field({ type: WET_MINE, wet: (x) => x > 200 })
  expect(wetMiddle.mines.wet(100, 100)).toBe(false)
  wetMiddle.mines.tread(100, 100, TrippedBy.Pig)
  wetMiddle.mines.update(2)
  expect(blasts(wetMiddle.heard)).toEqual([])
})

test('R2: a tile showing the revealed mine\'s picture is dry, so that one goes off', { tag: '@nodata' }, () => {
  // exe: weapons/wet-mine-tiles.md — the reveal writes its art over the tile's
  // record (0x4A6DB0), the water test reads that record, and Mine.tim has not a
  // wet texel. Class 5 is a detector (0x4768D5), class 0 is not.
  const outcome = (watcher: Pig): { wet: boolean; blasts: number } => {
    const { mines, heard } = field({ type: WET_MINE, pigs: [watcher] })
    mines.update(0)
    const wet = mines.wet(CENTRE, CENTRE)
    mines.tread(200, 200, TrippedBy.Pig)
    mines.update(2)
    return { wet, blasts: blasts(heard).length }
  }
  const beside = CENTRE + 512
  expect(outcome(pigAt(beside, CENTRE, 5))).toEqual({ wet: false, blasts: 1 })
  expect(outcome(pigAt(beside, CENTRE, 0))).toEqual({ wet: true, blasts: 0 })
  // Out of the 3×3 round it (0x476B11) the tile wears its own picture.
  expect(outcome(pigAt(beside + 512, CENTRE, 5))).toEqual({ wet: true, blasts: 0 })
})

test('R2: a detector that walks onto it puts the tile\'s own water back, and it sinks', { tag: '@nodata' }, () => {
  // exe: 0x4A7730, 0x4768C0 — entering another tile restores the 3×3 round the
  // one it left, and the stamp pass skips a tile whose bit the tread has cleared
  // (0x476B4A): the next step's contact finds the tile's own art.
  const engineer = pigAt(CENTRE + 512, CENTRE, 5)
  const { mines, heard } = field({ type: WET_MINE, pigs: [engineer] })
  mines.update(STEP)
  engineer.position.x = CENTRE + 200
  expect(mines.wet(engineer.position.x, CENTRE)).toBe(false)
  mines.tread(engineer.position.x, CENTRE, TrippedBy.Pig)
  mines.update(STEP)
  mines.update(2)
  expect(heard.some((one) => one.kind === 'doused')).toBe(true)
  expect(blasts(heard)).toEqual([])
})

/** The four shells as they leave: the exe's yaw, pitch and height over the
 * blast, in the order they were made. */
const leaving = (shells: readonly Lobbed[], from: Point): { yaw: number; aim: number; up: number }[] =>
  shells.map((one) => ({ yaw: Math.round(yawOfHeading(one.heading)) & 0xfff, aim: one.aim, up: from.y - one.y }))

/** exe: 0x433DB1..0x4340A0 — three at 0x3B6 (0x433E77), 0x555 of yaw apart from
 * the mine's own (0x433E45) and 40 higher each (0x433E89), then one straight up
 * (0x433F66) at 120. The yaw of a vertical shot is nothing to see. */
const fourFrom = (base: number) => [
  { yaw: base & 0xfff, aim: 0x3b6, up: 0 },
  { yaw: (base + 0x555) & 0xfff, aim: 0x3b6, up: 40 },
  { yaw: (base + 0xaaa) & 0xfff, aim: 0x3b6, up: 80 },
  { yaw: expect.any(Number), aim: 0x400, up: 120 }
]

test('R3: a buried anti-personnel mine lets go four of the mortar\'s sub-shells as it bursts', { tag: '@nodata' }, () => {
  for (const by of [TrippedBy.Pig, TrippedBy.Round]) {
    const { mines, lobs, heard } = field({ antiPersonnel: true })
    mines.tread(200, 200, by)
    mines.update(1)
    const at = heard.flatMap((one) => (one.kind === 'blasted' ? [one.at] : []))
    expect(at).toHaveLength(1)
    // exe: id 0x18F, kind 11 (0x433EAE), nobody's (owner 0).
    const shells = lobs.all()
    expect(shells.map((one) => one.skill)).toEqual([SUB_SHELL, SUB_SHELL, SUB_SHELL, SUB_SHELL])
    expect(shells.every((one) => one.owner === undefined)).toBe(true)
    // exe: 0x433E45 — round from the mine's own yaw, which is 0 for a tile's.
    expect(leaving(shells, at[0])).toEqual(fourFrom(0))
    // …and at half a charge, 0x800: 250 a frame halved (0x432159).
    for (const one of shells) {
      expect(Math.hypot(one.vx, one.vy, one.vz)).toBeCloseTo(fromExeSpeed(125), 6)
    }
  }
})

test('R3: a laid anti-personnel mine refused its tile turns them by its layer\'s heading', { tag: '@nodata' }, () => {
  const heading = 0.7
  const sapper = pigAt(3000, 3000, 5, heading)
  const { mines, lobs, heard } = field({ pigs: [sapper] })
  expect(mines.lay(sapper, AP_MINE)).toBe(true)
  // It keeps the way its layer faced at the lay, whichever way it turns after.
  sapper.heading = 2.5
  mines.bedAll()
  mines.update(2)
  const at = heard.flatMap((one) => (one.kind === 'blasted' ? [one.at] : []))
  expect(at).toHaveLength(1)
  // exe: 0x47B31B — the lay hands the constructor the pig's own yaw.
  expect(leaving(lobs.all(), at[0])).toEqual(fourFrom(Math.round(yawOfHeading(heading))))
})

test('R3: a plain mine throws none, buried or laid', { tag: '@nodata' }, () => {
  // exe: 0x435A6C — kinds 38 and 40 go to 0x433CD0, which only blasts.
  const buried = field()
  buried.mines.tread(200, 200, TrippedBy.Pig)
  buried.mines.update(1)
  expect(blasts(buried.heard)).toHaveLength(1)
  expect(buried.lobs.all()).toEqual([])
  const sapper = pigAt(3000, 3000, 5)
  const laid = field({ pigs: [sapper] })
  laid.mines.lay(sapper, 35)
  laid.mines.bedAll()
  laid.mines.update(2)
  expect(blasts(laid.heard)).toHaveLength(1)
  expect(laid.lobs.all()).toEqual([])
})

test('R3: the shells fly up, come down round the mine and burst on the ground', { tag: '@nodata' }, () => {
  const { mines, lobs, heard } = field({ antiPersonnel: true })
  mines.tread(200, 200, TrippedBy.Pig)
  mines.update(1)
  for (let i = 0; i < 60 * 30 && lobs.all().length > 0; i++) lobs.update(STEP)
  expect(lobs.all()).toEqual([])
  const [mine, ...shells] = blasts(heard)
  expect(shells).toHaveLength(4)
  const off = shells.map((one) => Math.hypot(one.x - mine.x, one.z - mine.z)).sort((a, b) => a - b)
  // The vertical one comes back down where it went up; the three lean out.
  expect(off[0]).toBeLessThan(2)
  expect(off[1]).toBeGreaterThan(100)
})
