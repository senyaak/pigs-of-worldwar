// PHASE 002 (domain) — a THROWN pig and the mines under its flight. Pure, no Electron.
//
// The exe's pig contact with the landscape (0x476D30, `movement/walk-contacts.md`
// § The ground) reads the mine bit of the tile under the body (0x476DF2) before
// it hands the touch on to the landing (0x4770D0), so a flying pig sets off each
// mine tile it TOUCHES, on that touch (lib/game/mineContact.ts). #195: on
// LIBERATE a pig thrown at a grenade's knock came down on a mine tile and the
// remake set it off only once its get-up had run down, through the tread.

import { test, expect } from '@playwright/test'

import { flingSpeed } from '../src/lib/game/blast'
import { lobOf } from '../src/lib/game/grenade'
import { createTumbles, flingVelocity } from '../src/lib/game/tumble'
import { createMines } from '../src/lib/game/mines'
import type { Mines } from '../src/lib/game/mines'
import { tripOnContact } from '../src/lib/game/mineContact'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { WaterArm } from '../src/lib/game/landing'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_STREAM } from '../src/lib/game/random'
import { NO_POSE } from '../src/lib/game/pose'
import { NO_BODY } from '../src/lib/game/body'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

/** A tile's side: the map's 512 (`(x + 0x4000) >> 9`, 0x476D62). */
const TILE = 512

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 1,
    name: 'GINGER',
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

/** The throw LIBERATE's pig took: the debug fling's, a grenade's knock 45° up
 * along +z (three/battle/debugSurface.ts `flingOther`). */
const grenadeThrow = (): ReturnType<typeof flingVelocity> => {
  const grenade = lobOf(19)
  if (grenade === null) throw new Error('skill 19 is not a lob')
  return flingVelocity(flingSpeed(grenade.force, 1), 0)
}

/** A flat map whose mine tiles are the ones `mined` says, by row. */
const field = (mined: (row: number) => boolean): TerrainQuery =>
  terrain(
    () => 0,
    (x, z) => (mined(Math.floor((z + 0x4000) / TILE)) && Math.floor((x + 0x4000) / TILE) === 32 ? { type: TILE_MINE } : {})
  )

interface Run {
  /** Every frame the body came down onto the ground after being off it, and
   * where — read off the flight itself, not off the mines. */
  touches: { frame: number; x: number; z: number }[]
  /** The frame each mine went off on, and where. */
  tripped: { frame: number; x: number; z: number; tumbling: boolean }[]
  rest: { x: number; z: number }
}

/** Throw a pig from (0, `z`) across `query` and step the flight to its end. */
function thrown(query: TerrainQuery, z: number): Run {
  const pig = pigAt(0, z)
  const touches: Run['touches'] = []
  const tripped: Run['tripped'] = []
  let frame = 0
  const mines = createMines(
    {
      ...NO_SHELLS,
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      query,
      random: () => 0,
      pose: NO_POSE
    },
    () => undefined
  )
  const tumbles = createTumbles(
    { query, pigs: () => [pig], obstacles: new ObstacleField([]), mines, training: false, random: NO_STREAM },
    (event) => {
      if (event.kind !== 'mineTripped') return
      tripped.push({ frame, x: event.at.x, z: event.at.z, tumbling: tumbles.has(pig) })
    }
  )
  tumbles.fling(pig, grenadeThrow())
  // Y is down: off the ground is over it, a smaller y.
  const off = (): boolean => pig.position.y < query.height(pig.position.x, pig.position.z) - 0.5
  let wasOff = off()
  while (tumbles.has(pig) && frame < 400) {
    frame++
    tumbles.update(STEP_SECONDS)
    const nowOff = off()
    if (wasOff && !nowOff) touches.push({ frame, x: pig.position.x, z: pig.position.z })
    wasOff = nowOff
  }
  expect(tumbles.has(pig), 'the throw ran to its end').toBe(false)
  return { touches, tripped, rest: { x: pig.position.x, z: pig.position.z } }
}

const rowOf = (z: number): number => Math.floor((z + 0x4000) / TILE)

/** How far along +z the throw's first contact is, scouted on ground mined all over. */
const firstTouch = (): number => {
  const scout = thrown(field(() => true), 0)
  expect(scout.tripped.length, 'the throw touches the ground').toBeGreaterThan(0)
  return scout.tripped[0].z
}

/** Steps from the one a pig is down in to the end of the exe's frame, where its contact
 * is answered (0x4167E8, 0x416896): under a frame of them. */
const FRAME_STEPS = FRAME_SECONDS / STEP_SECONDS
const onTheTouch = (run: Run): void => {
  expect(run.tripped.length).toBe(1)
  const late = run.tripped[0].frame - run.touches[0].frame
  expect(late, 'the frame of the first touch').toBeGreaterThanOrEqual(0)
  expect(late, 'the frame of the first touch').toBeLessThan(FRAME_STEPS)
}

test('a thrown pig that comes down on a mine tile sets it off ON THE TOUCH, not after the get-up', { tag: '@nodata' }, () => {
  // LIBERATE's throw (#195): it comes down on a mine and stays on its tile.
  const reach = firstTouch()
  // From the middle of a tile, so the touch and the rest are in one tile further on.
  const start = 32 * TILE - 0x4000 + 16
  const mined = rowOf(start + reach)
  const run = thrown(field((row) => row === mined), start)
  expect(rowOf(run.rest.z), 'it rests on the mined tile, as on LIBERATE').toBe(mined)

  // exe: movement/walk-contacts.md, 0x476DF2 — the ground contact reads the mine
  // bit before the landing dispatch 0x4770D0: the first touch sets it off.
  onTheTouch(run)
  // …while the throw still holds the pig: before the get-up has run down, which
  // is when the tread would have found it.
  expect(run.tripped[0].tumbling).toBe(true)
})

test('a thrown pig that touches a mine tile and bounces on off it still sets that mine off', { tag: '@nodata' }, () => {
  const reach = firstTouch()
  // The first touch 8 short of a tile's far edge, so a bounce carries it over.
  const edge = 40 * TILE - 0x4000
  const start = edge - 8 - reach
  const mined = rowOf(start + reach)
  const run = thrown(field((row) => row === mined), start)
  expect(rowOf(run.touches[0].z), 'the first touch is on the mined tile').toBe(mined)
  expect(rowOf(run.rest.z), 'and it comes to rest on the next one').toBe(mined + 1)

  // exe: weapons/wet-mine-tiles.md, 0x476D30 — "it trips the mine wherever on the
  // tile the pig comes down"; the tile it rests on decides nothing.
  onTheTouch(run)
  expect(rowOf(run.tripped[0].z), 'heard where the pig touched').toBe(mined)
})

test('a thrown pig flying OVER a mine tile sets nothing off', { tag: '@nodata' }, () => {
  const reach = firstTouch()
  expect(reach, 'the throw clears a whole tile before it touches').toBeGreaterThan(TILE + 16)
  // Launched 8 short of a tile's edge: the next tile is under the flight, and the
  // touch is past it.
  const edge = 40 * TILE - 0x4000
  const start = edge - 8
  const over = rowOf(edge)
  const run = thrown(field((row) => row === over), start)
  expect(run.touches.every((one) => rowOf(one.z) !== over), 'nothing touches the mined tile').toBe(true)
  // exe: weapons/mine-tile-contacts.md, 0x4A8B41 — the mine is read only in a
  // contact's handler; the air above a tile makes none.
  expect(run.tripped).toEqual([])
})

test('only a touch on the LANDSCAPE reads the tile: an object\'s top does not, water does', { tag: '@nodata' }, () => {
  const query = field(() => true)
  const pig = pigAt(0, 0)
  const asked: number[] = []
  const mines: Pick<Mines, 'tread'> = { tread: () => (asked.push(1), true) }
  const heard: BattleEvent[] = []
  const state = createLocomotion(query, 0, 0, 0)

  // exe: weapons/mine-tile-contacts.md, 0x4A8B4C — a contact with an object's
  // body goes to `Pig::OnHit` (slot +0x54, movement/pig-onhit.md), not to the
  // landscape's 0x476D30, and 0x477390..0x47855F reads no tile byte.
  state.impact = { speed: 100, flying: true, onObject: true, surface: 0 }
  tripOnContact(pig, state, mines, (event) => heard.push(event))
  expect(asked.length).toBe(0)

  // exe: movement/walk-contacts.md, 0x476D30 — the landscape's contact.
  state.touchedGround = { x: 0, z: 0 }
  tripOnContact(pig, state, mines, (event) => heard.push(event))
  expect(asked.length).toBe(1)

  // exe: weapons/wet-mine-tiles.md — 0x476D30..0x477030 calls no `IsInWater`, so a
  // touch on a wet tile, which makes the water arm and no impact, counts too.
  const wet = terrain(
    () => 0,
    () => ({ type: TILE_MINE | TILE_WATER | 4 })
  )
  const wader = createLocomotion(wet, 0, 0, 0)
  wader.airborne = { vx: 0, vy: 100, vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(wader, wet, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
  expect(wader.waterArm).toBe(WaterArm.Settle)
  expect(wader.impact).toBeNull()
  tripOnContact(pig, wader, mines, (event) => heard.push(event))
  expect(asked.length).toBe(2)

  // …and it reads, it does not spend: the landing's charge still gets them.
  expect(wader.waterArm).toBe(WaterArm.Settle)
  expect(heard.filter((event) => event.kind === 'mineTripped').length).toBe(2)
})
