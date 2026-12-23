// A TAKEN CRATE IS BACK AT THE START OF THE NEXT TURN — the rule, on the proving
// ground's own records with nothing around it.
//
// `[play]`, 2026-11-02 (docs/facts/proving-ground.md): "one round per crate per
// turn". The whole chain through the handover, on the real map, is
// e2e/000/proving-ground-headless.spec.ts; what is drawn is
// e2e/002/proving-crates.spec.ts.

import { test, expect } from '@playwright/test'

import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { MAX_SLOTS, amountOf, give } from '../src/lib/game/inventory'
import type { Pickup } from '../src/lib/game/pickups'
import { CRATE_ROUNDS, CRATE_SKILLS, provingGroundObjects } from '../src/lib/game/provingGround'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { SKILL } from '../src/lib/game/skills'

const SKILL_IN_CRATE = SKILL.TNT

const pigAt = (x: number, y: number, z: number): Pig =>
  ({
    id: 0,
    health: 50,
    carrying: [],
    holding: null,
    position: { x, y, z }
  }) as unknown as Pig

interface Bench {
  scenery: Scenery
  heard: BattleEvent[]
  crate: Pickup
  /** Standing in the crate, carrying nothing. */
  pig: Pig
}

const bench = (returning: boolean): Bench => {
  const heard: BattleEvent[] = []
  const scenery = createScenery(
    provingGroundObjects(),
    false,
    returning,
    () => {
      throw new Error('no proving-ground crate carries a command that clears the pig')
    },
    () => {
      throw new Error('nothing drops in on the proving ground')
    },
    () => {
      throw new Error('no proving-ground record makes a crate')
    },
    () => {
      throw new Error('nothing rolls while a crate is collected')
    },
    (event) => heard.push(event),
    () => false
  )
  const crate = scenery.remaining().find((one) => one.skill === SKILL_IN_CRATE)
  if (!crate) throw new Error(`no crate of skill ${SKILL_IN_CRATE}`)
  return { scenery, heard, crate, pig: pigAt(crate.x, crate.body.bottom, crate.z) }
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((event) => event.kind === kind).length

const onGround = ({ scenery, crate }: Bench): boolean => scenery.remaining().some((one) => one.id === crate.id)

const goneList = ({ scenery }: Bench): number[] => scenery.obstacles.changes().gone

/** A pig's pockets full of everything but the crate's own skill. */
const fill = (pig: Pig): void => {
  for (const skill of CRATE_SKILLS) {
    if (pig.carrying.length === MAX_SLOTS) return
    if (skill !== SKILL_IN_CRATE) give(pig.carrying, skill, 1)
  }
}

test('a taken crate hands over one round and stays off the ground for the rest of the turn', { tag: '@nodata' }, () => {
  const one = bench(true)
  const { scenery, heard, crate, pig } = one

  expect(scenery.collect(pig)).toBe(SKILL_IN_CRATE)
  expect(count(heard, 'collected')).toBe(1)
  expect(amountOf(pig.carrying, SKILL_IN_CRATE)).toBe(CRATE_ROUNDS)
  expect(onGround(one)).toBe(false)
  expect(goneList(one)).toContain(crate.id)
  // Hidden and not deleted: a crate that returns needs its mesh (three/props.ts).
  expect(heard).toContainEqual({ kind: 'shown', id: crate.id, visible: false })
  expect(count(heard, 'taken')).toBe(0)

  // Stood on, frame after frame: [play] "one round per crate per turn".
  for (let frame = 0; frame < 60; frame++) expect(scenery.collect(pig)).toBeNull()
  expect(count(heard, 'collected')).toBe(1)
  expect(amountOf(pig.carrying, SKILL_IN_CRATE)).toBe(CRATE_ROUNDS)
})

test('at the start of the next turn it is back, drawn and takeable, for a second round', { tag: '@nodata' }, () => {
  const one = bench(true)
  const { scenery, heard, crate, pig } = one
  scenery.collect(pig)

  scenery.turnStarted([pig])
  expect(onGround(one)).toBe(true)
  expect(goneList(one)).not.toContain(crate.id)
  expect(heard.at(-1)).toEqual({ kind: 'shown', id: crate.id, visible: true })

  expect(scenery.collect(pig)).toBe(SKILL_IN_CRATE)
  expect(amountOf(pig.carrying, SKILL_IN_CRATE)).toBe(2 * CRATE_ROUNDS)
  expect(count(heard, 'collected')).toBe(2)

  // A turn start with nothing away announces nothing.
  scenery.turnStarted([pig])
  const said = heard.length
  scenery.turnStarted([pig])
  expect(heard.length).toBe(said)
})

test('a pig with fifteen skills takes nothing and the crate stays, without a word', { tag: '@nodata' }, () => {
  const one = bench(true)
  const { scenery, heard, crate, pig } = one
  fill(pig)
  // exe: 0x466851, asked before the hand-over (skills/full-kit-crate.md).
  expect(pig.carrying.length).toBe(MAX_SLOTS)

  expect(scenery.collect(pig)).toBeNull()
  scenery.collect(pig)
  expect(count(heard, 'refused')).toBe(0)
  expect(count(heard, 'collected')).toBe(0)
  expect(onGround(one)).toBe(true)
  expect(goneList(one)).not.toContain(crate.id)
  expect(amountOf(pig.carrying, SKILL_IN_CRATE)).toBe(0)
})

test('one whose place a full pig is in waits until that pig is out of it, wherever it was taken', { tag: '@nodata' }, () => {
  const one = bench(true)
  const { scenery, crate, pig } = one
  const home = { ...pig.position }
  // Thrown 2000 aside before it is taken: its place is where the map put it.
  const [lying] = scenery.lying().filter(({ id }) => id === crate.id)
  scenery.place({ ...lying, at: { ...lying.at, x: lying.at.x + 2000 } })
  pig.position = { ...home, x: home.x + 2000 }
  expect(scenery.collect(pig)).toBe(SKILL_IN_CRATE)
  fill(pig)

  pig.position = home
  scenery.turnStarted([pig])
  expect(onGround(one)).toBe(false)
  scenery.turnStarted([pig])
  expect(onGround(one), 'still in it').toBe(false)
  pig.position = { ...home, x: home.x + 2000 }
  scenery.turnStarted([pig])
  expect(onGround(one)).toBe(true)
})

test('control: where crates do not come back, a taken one is gone for good', { tag: '@nodata' }, () => {
  const one = bench(false)
  const { scenery, heard, crate, pig } = one
  scenery.collect(pig)
  expect(heard).toContainEqual({ kind: 'taken', id: crate.id })
  expect(count(heard, 'shown')).toBe(0)

  scenery.turnStarted([pig])
  expect(onGround(one)).toBe(false)
  expect(goneList(one)).toContain(crate.id)
  expect(count(heard, 'shown')).toBe(0)
  expect(scenery.collect(pig)).toBeNull()
  expect(amountOf(pig.carrying, SKILL_IN_CRATE)).toBe(CRATE_ROUNDS)
})
