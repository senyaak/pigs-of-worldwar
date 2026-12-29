// PHASE 002 (domain) — A PICKUP WITH NOTHING WRITTEN IN IT IS TAKEN TOO (#1669). Pure, no
// installation: the records are the shipped ones, field by field (unit/unwrittenPickups.ts,
// held to the installed game by e2e/000/unwritten-pickups.spec.ts).
//
// `[exe]` `skills/random-drop.md` and `skills/crate-makers.md` in the disasm repo. The
// loader makes a pickup of every record of the kind and writes −1 for what no record says
// (0x4A5B40..0x4A5C0C); the hand-over rolls it. lib/game/crateRoll.ts.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { ROLLED_SKILLS, openCrate } from '../src/lib/game/crateRoll'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField, isSolid } from '../src/lib/game/obstacles'
import { UNWRITTEN } from '../src/lib/game/pickups'
import { createScenery, restingPlaceOf } from '../src/lib/game/scenery'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'
import { UNWRITTEN_PICKUPS, recordOf } from './unwrittenPickups'
import type { UnwrittenPickup } from './unwrittenPickups'

/** The exe's `rand()`, these numbers in this order; one too many is an error. */
const drawing = (...numbers: number[]): { rand: () => number; left: () => number } => ({
  rand: () => {
    const next = numbers.shift()
    if (next === undefined) throw new Error('a draw too many')
    return next
  },
  left: () => numbers.length
})

const shipped = (map: string): UnwrittenPickup => {
  const found = UNWRITTEN_PICKUPS.find((one) => one.map === map)
  if (found === undefined) throw new Error(`no pickup of ${map}`)
  return found
}
const WEAPONS = UNWRITTEN_PICKUPS.filter(({ name }) => name === 'CRATE1' || name === 'CRATE4')
const HEALTHS = UNWRITTEN_PICKUPS.filter(({ name }) => name === 'CRATE2')

const pigAt = ({ x, y, z }: { x: number; y: number; z: number }): Pig =>
  ({ id: 0, health: 50, medals: 0, carrying: [], holding: null, body: NO_BODY, position: { x, y, z } }) as unknown as Pig

/** The record on its map's scenery, its handover come if it waits for one, and a pig
 * standing in it. `numbers` are the draws the battle's stream has left. */
const standingIn = (record: MapObject, ...numbers: number[]) => sceneryOver(record, null, numbers)

const sceneryOver = (record: MapObject, returnsOn: (() => number) | null, numbers: number[]) => {
  const at = restingPlaceOf(record)
  const pig = pigAt({ x: at.x, y: at.y + record.box.y / 2, z: at.z })
  const heard: BattleEvent[] = []
  const stream = drawing(...numbers)
  const scenery = createScenery(
    [record],
    false,
    false,
    () => pig,
    () => {},
    () => 0,
    () => stream.rand() / 0x8000,
    (event) => heard.push(event),
    () => false,
    returnsOn
  )
  scenery.handedOver(255)
  return { scenery, pig, heard, left: stream.left }
}

test.describe('the roll', () => {
  const weapon = { skill: UNWRITTEN, amount: UNWRITTEN }

  test('R1: the amount is drawn first, 1, 2 or 3 at seven, two and one in ten', { tag: '@nodata' }, () => {
    // exe: 0x46548E..0x4654B2 — rand % 10: 0..6, 7 and 8, 9.
    const amounts = Array.from({ length: 10 }, (_, drawn) => openCrate(weapon, drawing(drawn, 0).rand).amount)
    expect(amounts).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2, 3])
  })

  test('R1: …then the skill, one of 31', { tag: '@nodata' }, () => {
    // exe: 0x4654B4..0x4655C7, the table 0x465A28 — rand % 31 by index.
    const skills = Array.from({ length: 31 }, (_, drawn) => openCrate(weapon, drawing(0, drawn).rand).skill)
    expect(skills).toEqual([
      6, 5, 8, 9, 10, 14, 15, 16, 17, 18, 20, 21, 22, 24, 25, 26, 28, 29, 31, 32, 33, 34, 35, 36, 37, 38, 50, 56, 57, 58, 59
    ])
    expect(openCrate(weapon, drawing(9, 31).rand)).toEqual({ skill: 6, amount: 3 })
  })

  test('R2: a health crate 10, 20 or 50 points, at ten, five and one in sixteen', { tag: '@nodata' }, () => {
    // exe: 0x465931..0x465960 — rand & 15: 0..9, 10..14, 15.
    const points = Array.from({ length: 16 }, (_, drawn) => openCrate({ skill: null, amount: UNWRITTEN }, drawing(drawn).rand).amount)
    expect(points).toEqual([...Array(10).fill(10), ...Array(5).fill(20), 50])
  })

  test('UNCHANGED: a crate with contents hands them over; a health crate\'s draw is made and thrown away', { tag: '@nodata' }, () => {
    // exe: 0x465485..0x465488 — no draw for a skill written in it.
    expect(openCrate({ skill: SKILL.TNT, amount: 2 }, drawing().rand)).toEqual({ skill: SKILL.TNT, amount: 2 })
    // The ladder's, unlimited: its −1 is an amount and no roll (0x496FDD).
    expect(openCrate({ skill: 29, amount: -1 }, drawing().rand)).toEqual({ skill: 29, amount: -1 })
    // exe: 0x465931 — drawn ahead of the test 0x465939.
    const { rand, left } = drawing(15)
    expect(openCrate({ skill: null, amount: 20 }, rand)).toEqual({ skill: null, amount: 20 })
    expect(left()).toBe(0)
  })
})

test.describe('the shipped ones', () => {
  test('none is in the way of anything', { tag: '@nodata' }, () => {
    expect(WEAPONS).toHaveLength(13)
    expect(HEALTHS).toHaveLength(2)
    for (const one of UNWRITTEN_PICKUPS) {
      const record = recordOf(one)
      expect(isSolid(record), `${one.map} ${record.id}`).toBe(false)
      expect(new ObstacleField([record]).obstacles, `${one.map} ${record.id}`).toEqual([])
    }
  })

  test('R1: a pig in a weapon crate has a rolled weapon and the crate is gone', { tag: '@nodata' }, () => {
    for (const one of WEAPONS) {
      const record = recordOf(one)
      // Nine of ten is 3 rounds, 29 of the 31 is 58 AIR STRIKE. CMASS's field 14 is a
      // command, and RIDGE's fields 15 and 16 say 14 and 2: neither is read
      // (exe: 0x4A5B52..0x4A5B9C).
      const { scenery, pig, heard, left } = standingIn(record, 9, 29)
      expect(scenery.collect(pig), one.map).toBe(58)
      expect(pig.carrying, one.map).toEqual([expect.objectContaining({ skill: 58, amount: 3 })])
      expect(left(), one.map).toBe(0)
      expect(heard, one.map).toContainEqual({ kind: 'collected', skill: 58, amount: 3, given: 3, pig: 0 })
      expect(heard, one.map).toContainEqual({ kind: 'taken', id: record.id })
      expect(scenery.remaining(), one.map).toEqual([])
      expect(scenery.collect(pig), one.map).toBeNull()
    }
  })

  test('R2: a pig in a health crate has the rolled points, not the 20 its record says', { tag: '@nodata' }, () => {
    for (const one of HEALTHS) {
      for (const [drawn, points] of [[0, 10], [10, 20], [15, 50]] as const) {
        const { scenery, pig, heard } = standingIn(recordOf(one), drawn)
        scenery.collect(pig)
        expect(pig.health, `${one.map} on ${drawn}`).toBe(50 + points)
        expect(heard, one.map).toContainEqual(expect.objectContaining({ kind: 'healed', amount: points }))
        expect(scenery.remaining(), one.map).toEqual([])
      }
    }
  })

  test('UNCHANGED: a full kit takes no weapon crate and nothing is drawn, a health crate it does', { tag: '@nodata' }, () => {
    // exe: 0x466851..0x466880 — the kind and the slots, ahead of the hand-over.
    const full = (pig: Pig): void => {
      for (let k = 0; k < MAX_SLOTS; k++) pig.carrying.push({ skill: SKILL.GRENADE, amount: 1 })
    }
    const weapon = standingIn(recordOf(shipped('RIDGE')), 0, 0)
    full(weapon.pig)
    expect(weapon.scenery.collect(weapon.pig)).toBeNull()
    expect(weapon.left()).toBe(2)
    expect(weapon.scenery.remaining()).toHaveLength(1)
    const health = standingIn(recordOf(shipped('TWIN')), 0)
    full(health.pig)
    health.scenery.collect(health.pig)
    expect(health.pig.health).toBe(60)
  })

  test('R1: one that comes back in a death match is rolled anew', { tag: '@nodata' }, () => {
    // exe: 0x464680 writes neither `[crate+0x94]` nor `[crate+0x98]`, and 0x465485 rolls into
    // registers alone. The roll is made ahead of the reset's own draw (0x4668AD, 0x466893).
    const order: string[] = []
    const { scenery, pig, left } = sceneryOver(recordOf(shipped('RIDGE')), () => order.push(`${left()} left`) + 255, [0, 0, 9, 29])
    expect(scenery.collect(pig)).toBe(6)
    expect(order).toEqual(['2 left'])
    scenery.handedOver(300)
    expect(scenery.collect(pig)).toBe(58)
    expect(pig.carrying).toContainEqual(expect.objectContaining({ skill: 58, amount: 3 }))
  })

  test("R5: BAY's PROMOTION POINT is one more on the pig's tally, and gone", { tag: '@nodata' }, () => {
    // exe: 0x4A5B52..0x4A5C0C, 0x4659D2 — and no draw at all.
    const record = recordOf(shipped('BAY'))
    const { scenery, pig, heard } = standingIn(record)
    scenery.collect(pig)
    expect(pig.medals).toBe(1)
    expect(pig.carrying).toEqual([])
    // The whoop is the event's (renderer audio/battleAudio.ts).
    expect(heard).toContainEqual({ kind: 'promotionPoint', pig: 0, total: 1 })
    expect(heard).toContainEqual({ kind: 'taken', id: record.id })
    expect(scenery.remaining()).toEqual([])
  })
})

test.describe('in a battle', () => {
  const CRATE = 60
  const TANK = 2
  /** RIDGE's crate, brought to flat ground ahead of the pig, down the x axis. */
  const crate = (over: Readonly<Record<number, number>> = {}): MapObject =>
    recordOf(shipped('RIDGE'), { 0: -700, 1: 96, 2: 0, ...over })

  interface Field {
    engine: Engine
    acting: Pig
    heard: BattleEvent[]
    until(done: () => boolean, what: string): void
  }
  const field = (objects: MapObject[]): Field => {
    const flat = (): number => 0
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['acting'] },
        { name: 'B', pigNames: ['other'] }
      ],
      spawns: [
        { x: 0, z: 0, heading: 0, body: NO_BODY },
        { x: 8000, z: 8000, heading: 0, body: NO_BODY }
      ]
    })
    game.cutTurnStart()
    const bus = createBus()
    const heard: BattleEvent[] = []
    bus.on((event) => void heard.push(event))
    const engine = createEngine({
      world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: false },
      bus,
      onChanged: () => {},
      query: terrain(flat),
      seed: 7
    })
    for (let k = 0; k < 30; k++) engine.update(STEP_SECONDS)
    return {
      engine,
      acting: game.players[0].pigs[0],
      heard,
      until(done, what) {
        for (let k = 0; !done(); k++) {
          if (k > 900) throw new Error(`${what} never came: ${heard.map(({ kind }) => kind).join(' ')}`)
          engine.update(STEP_SECONDS)
        }
      }
    }
  }
  const taken = ({ heard }: Field): boolean => heard.some((event) => event.kind === 'taken' && event.id === CRATE)
  const collected = ({ heard }: Field) => {
    const event = heard.find(({ kind }) => kind === 'collected')
    if (event?.kind !== 'collected') throw new Error('nobody took it')
    return event
  }

  test('R1: a pig walks into it, takes it and walks on', { tag: '@nodata' }, () => {
    const one = field([crate()])
    one.engine.battle.warp(0, 0, -Math.PI / 2)
    one.engine.battle.setIntent(1, 0, true)
    one.until(() => taken(one), 'the crate')
    const { skill, amount } = collected(one)
    expect(ROLLED_SKILLS).toContain(skill)
    expect([1, 2, 3]).toContain(amount)
    expect(one.acting.carrying).toContainEqual(expect.objectContaining({ skill, gained: true }))
    // Nothing stands where it was.
    one.until(() => one.acting.position.x < -1000, 'the far side')
  })

  test('R1: a driver with room for it takes it, and the hull drives on', { tag: '@nodata' }, () => {
    const tank = {
      // Field 5 a quarter: a vehicle's record so turned points down −x.
      ...recordOf(shipped('RIDGE'), { 0: 0, 1: 192, 2: 0, 3: TANK, 5: 0x400, 7: 0, 8: 6, 9: 6, 10: 10, 12: 255 }),
      name: 'TANK'
    }
    const one = field([tank, crate({ 0: -1000 })])
    const hull = one.engine.indoors.all().find(({ id }) => id === TANK)
    if (hull === undefined) throw new Error('no TANK')
    const { x } = hull.box
    one.engine.indoors.seat(one.acting, hull, createLocomotion(one.engine.query, 0, 0, 0))
    one.engine.battle.setIntent(1, 0, true)
    const way = (): number => Math.abs(hull.box.x - x)
    one.until(() => taken(one), 'the crate')
    // exe: 0x4668AD → 0x465485 — the pig's own slots.
    expect(ROLLED_SKILLS).toContain(collected(one).skill)
    expect(one.heard.filter(({ kind }) => kind === 'crateBurst')).toEqual([])
    const there = way()
    one.until(() => way() > there + 200, 'the way on')
  })
})
