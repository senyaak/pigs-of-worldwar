// PHASE 002 (domain) — ONE VERTICAL UNIT: a height of the exe is that many of
// the map file's units. Pure, no Electron. #811.
//
// The source is `terrain/height.md` § In the remake: one vertical unit, the map
// file's own (the disasm repo): `Map::Load` halves every vertex height as it
// loads it (0x4A568B..0x4A5698) and everything that reads the ground doubles it
// back, so the exe's world height IS the file's number and a body 160 over the
// ground stands 160 of the file's units over it. The numbers below are written
// out plain: nothing here goes through a conversion of the engine's.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burst } from '../src/lib/game/blast'
import { catchesPig } from '../src/lib/game/blastCatch'
import { hidden } from '../src/lib/game/blastSight'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { lobCentre } from '../src/lib/game/lobFlight'
import { cellsOf, sampleHeight } from '../src/lib/game/mapCells'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { DropLift, createDrop } from '../src/lib/game/parachute'
import { clampHeight } from '../src/lib/game/roundFlight'
import { SKILL } from '../src/lib/game/skills'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { SINK_FRAMES, startSink, sinkFor } from '../src/lib/game/waterSink'
import type { Velocity } from '../src/lib/game/tumble'
import { terrain } from './fixture'

/** A pig standing with its soles at `y`, its centre 160 over them: half its
 * 320-tall box (`movement/collision-box.md` § A pig's box, 0x466F19). */
const pigAt = (x: number, y: number, z: number): Pig =>
  ({
    id: 1,
    name: 'SCOUT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y, z },
    body: { ...NO_BODY, footOffset: 160 },
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

/** Real lobs over `query`, with nothing else in the world. */
const lobsOver = (query: TerrainQuery, heard: BattleEvent[] = []): Lobs =>
  createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => void heard.push(event)
  )

test('R1 a laid TNT goes off 64 of the map file\'s units over the ground it lies on', { tag: '@nodata' }, () => {
  // Ground 300 up by the map's file.
  const heard: BattleEvent[] = []
  const lobs = lobsOver(terrain(() => 300), heard)
  const shot = lobs.drop(SKILL.TNT, { x: 0, y: -360, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error('TNT has no row')
  for (let frame = 0; frame < 100 && shot.resting !== true; frame++) lobs.update(FRAME_SECONDS)
  expect(shot.resting).toBe(true)
  shot.fuse = FRAME_SECONDS / 2
  lobs.update(FRAME_SECONDS)
  const at = heard.flatMap((event) => (event.kind === 'blasted' ? [event.at] : []))
  // exe: 0x4A568B..0x4A5698 — the ground is the file's 300; and
  // `weapons/fire/blast-push-projectile.md` § Where the blast is centred: a TNT's
  // seat is 64 over the ground (its half-height, 0x4322A2).
  expect(at).toEqual([{ x: 0, y: -364, z: 0 }])
})

test('R1 a pig dropping in starts 3072 over its marker, or 2560', { tag: '@nodata' }, () => {
  // exe: 0x4A568B..0x4A5698, and `parachute/drop-heights.md` — `y + 0xC00`
  // (0x4A67AB) and `y + 0xA00` (0x46701B), each with `rand & 0x1FF` more.
  expect(createDrop(-300, 0, DropLift.Pass).y).toBe(-3372)
  expect(createDrop(-300, 0, DropLift.Built).y).toBe(-2860)
})

test('R1 a doused projectile sinks 800 under the water before it is gone', { tag: '@nodata' }, () => {
  // exe: 0x4A568B..0x4A5698, and `weapons/fire/water-douse.md` — 0x20 a frame
  // (0x435FCA) for 0x19 frames (0x437D3B).
  const body = { y: 0 }
  const sink = startSink(body)
  expect(body.y).toBe(32)
  for (let frame = 1; frame < SINK_FRAMES; frame++) sinkFor(body, sink, FRAME_SECONDS)
  expect(body.y).toBe(800)
})

test('R1 the top of the world is 31766 up', { tag: '@nodata' }, () => {
  const round = (y: number): Parameters<typeof clampHeight>[0] => ({ x: 0, y, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0 }) as never
  // exe: 0x4A568B..0x4A5698, and 0x435F65..0x435F7C — a height over 31766 is put
  // at 31766.
  const under = round(-31766)
  expect(clampHeight(under)).toBe(false)
  const over = round(-31767)
  expect(clampHeight(over)).toBe(true)
  expect(over.y).toBe(-31766)
})

/** A pig on the tile next to a burst 780 under flat ground, both tiles by their
 * middles: 512 across. */
const UNDER = { x: 256, y: 780, z: 256 }
const NEXT = { x: 768, y: 0, z: 256 }
/** An anti-tank mine's row: radius 1024, force 3900, damage 2560 (0x4C2674). */
const MINE_RADIUS = 1024
const MINE = { damage: 2560, reach: blastReach(MINE_RADIUS), force: 3900 }

test('R2 a burst 780 under the ground takes 8 points off a pig on the next tile, and throws it up', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const pig = pigAt(NEXT.x, NEXT.y, NEXT.z)
  // exe: `weapons/fire/blast-under-ground.md` § A pig further off, the row for
  // 780 — caught.
  expect(catchesPig({ at: UNDER, radius: MINE_RADIUS }, pig)).toBe(true)
  const heard: BattleEvent[] = []
  const thrown: Velocity[] = []
  burst(
    UNDER,
    MINE,
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      fling: (_pig, velocity) => void thrown.push(velocity),
      sight: { ground: flat, boxes: () => [], spheres: () => [] }
    },
    (event) => void heard.push(event)
  )
  // exe: the same row — 8 points; thrown 13.4 across and 56.2 up a frame.
  expect(heard.flatMap((event) => (event.kind === 'damaged' ? [event.amount] : []))).toEqual([8])
  expect(thrown).toHaveLength(1)
  expect(thrown[0].vx * FRAME_SECONDS).toBeCloseTo(13.4, 1)
  expect(thrown[0].vy * FRAME_SECONDS).toBeCloseTo(-56.2, 1)
})

test('R2 a pig straight over a burst is caught while its feet are less than 1024 over it, and the ground hides it', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const over = pigAt(UNDER.x, 0, UNDER.z)
  // exe: `weapons/fire/blast-under-ground.md` § The bodies — caught at 780 and at
  // 910, "not even straight above" at 1050.
  expect(catchesPig({ at: UNDER, radius: MINE_RADIUS }, over)).toBe(true)
  expect(catchesPig({ at: { ...UNDER, y: 910 }, radius: MINE_RADIUS }, over)).toBe(true)
  expect(catchesPig({ at: { ...UNDER, y: 1050 }, radius: MINE_RADIUS }, over)).toBe(false)
  // exe: the same note § The two rays from under the ground — over the mine's own
  // tile both lines are cut by the ground, and a tile on neither is. The ground is
  // in the list while the burst is less than 1024 under it.
  const world = { ground: flat, boxes: () => [], spheres: () => [] }
  const sweep = { at: UNDER, effect: 0x4c, radius: MINE_RADIUS }
  expect(hidden(sweep, { x: UNDER.x, y: -160, z: UNDER.z }, world)).toBe(true)
  expect(hidden(sweep, { x: NEXT.x, y: -160, z: NEXT.z }, world)).toBe(false)
  expect(hidden({ ...sweep, at: { ...UNDER, y: 1023 } }, { x: UNDER.x, y: -160, z: UNDER.z }, world)).toBe(true)
  expect(hidden({ ...sweep, at: { ...UNDER, y: 1024 } }, { x: UNDER.x, y: -160, z: UNDER.z }, world)).toBe(false)
})

test('R3 the exe\'s ground sampler answers the file\'s height, one lower at an odd one', { tag: '@nodata' }, () => {
  const sampled = (file: number): number => sampleHeight(cellsOf(terrain(() => file)), 700, -900)
  // exe: `terrain/height.md` — the file's word is halved toward zero as it loads
  // (0x4A568B..0x4A5698) and `Map::SampleHeight` doubles it (0x4A5140).
  expect(sampled(300)).toBe(300)
  expect(sampled(301)).toBe(300)
  expect(sampled(1)).toBe(0)
  expect(sampled(-301)).toBe(-300)
})

test('UNCHANGED a grenade at rest on flat ground has its centre 63 over it', { tag: '@nodata' }, () => {
  const lobs = lobsOver(terrain(() => 300))
  const shot = lobs.drop(SKILL.GRENADE, { x: 0, y: -300, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error('the grenade has no row')
  shot.fuse = 100
  for (let frame = 0; frame < 25; frame++) lobs.update(FRAME_SECONDS)
  // exe: `movement/heightfield-sphere.md`, 0x40ABFF..0x40AC2B — a sphere of 64 is
  // seated at the ground plus the radius less one.
  expect(lobCentre(shot, 64).y).toBe(-363)
})
