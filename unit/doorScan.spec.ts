// THE DOOR SCAN — which building a pig may get into, and the one it may not: a
// building the other side is in. Pure.
//
// Every rule here is off the exe's own scan, `objects/door-scan.md` in the disasm
// repo: the building scan 0x46C8F0 and the vehicle scan 0x46C680, one routine over
// two lists.

import { test, expect } from '@playwright/test'

import { DOOR_ARC, NEAR_SQUARE, SCAN_RANGE } from '../src/lib/game/doorScan'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createIndoors } from '../src/lib/game/indoors'
import type { Indoors } from '../src/lib/game/indoors'
import type { LocomotionState } from '../src/lib/game/locomotion'
import type { MapObject } from '../src/lib/formats/pog'

/** A record of this model standing on flat ground, its centre at height 0. */
const record = (id: number, name: string, x: number, z: number): MapObject =>
  ({
    id,
    name,
    x,
    y: 0,
    z,
    yaw: 0,
    box: { x: 512, y: 352, z: 512 },
    contents: null
  }) as unknown as MapObject

/** Where a pig stood at the door — what `enter` keeps; nothing here reads it back. */
const FOOTING = { x: 0, y: 0, z: 0, heading: 0 } as unknown as LocomotionState

/** This engine's forward is (sin h, cos h): facing −x is −π/2, facing +x is π/2. */
const FACING_MINUS_X = -Math.PI / 2
const FACING_PLUS_X = Math.PI / 2

interface Field {
  game: Game
  indoors: Indoors
  /** Side 0's pigs, then side 1's. */
  ours: Pig[]
  theirs: Pig[]
}

/** Two sides, every pig standing at the origin, and these records on the map. */
const field = (objects: MapObject[], ours = 3, theirs = 1): Field => {
  const at = { x: 0, z: 0, heading: 0 }
  const game = new Game({
    players: [
      { name: 'A', pigNames: Array.from({ length: ours }, (_, k) => `a${k}`) },
      { name: 'B', pigNames: Array.from({ length: theirs }, (_, k) => `b${k}`) }
    ],
    spawns: Array.from({ length: ours + theirs }, () => ({ ...at }))
  })
  const sideOf = (pig: Pig): number => game.players.findIndex((player) => player.pigs.includes(pig))
  const indoors = createIndoors(objects, () => {}, sideOf)
  return { game, indoors, ours: game.players[0].pigs, theirs: game.players[1].pigs }
}

const PILLBOX = record(1, 'PILLBOX', 0, 0)

test.describe('a building the other side holds is refused', () => {
  test('one enemy in a pillbox with room for two, and nobody else gets in', { tag: '@nodata' }, () => {
    const { indoors, ours, theirs } = field([PILLBOX])
    expect(indoors.enter(theirs[0], FOOTING), 'the enemy went in').toBe(true)
    expect(indoors.occupants(PILLBOX.id)).toBe(1)
    // exe: objects/door-scan.md, 0x46CA6B — 0x43F910 answers the first occupant's
    // team and a different one from `[pig+0x194]` skips the building, whatever
    // room it has left (the pillbox holds two: 0x4C2E0C, lib/game/buildings.ts).
    expect(indoors.reachable(ours[0]), 'an enemy pillbox offered as a door').toBeNull()
    expect(indoors.enter(ours[0], FOOTING), 'jumped in on top of the enemy').toBe(false)
    expect(indoors.occupants(PILLBOX.id)).toBe(1)
  })

  test('an empty one takes anybody', { tag: '@nodata' }, () => {
    const { indoors, ours, theirs } = field([PILLBOX])
    // exe: objects/door-scan.md, 0x43F91A — an empty list answers 0, which passes.
    expect(indoors.reachable(ours[0])?.id).toBe(PILLBOX.id)
    expect(indoors.reachable(theirs[0])?.id).toBe(PILLBOX.id)
  })

  test("a friend's takes another while there is room, and none once it is full", { tag: '@nodata' }, () => {
    const { indoors, ours, theirs } = field([PILLBOX])
    expect(indoors.enter(ours[0], FOOTING)).toBe(true)
    // exe: objects/door-scan.md, 0x46CA73 — the same team passes the side test.
    expect(indoors.reachable(ours[1])?.id, "a friend's pillbox refused").toBe(PILLBOX.id)
    expect(indoors.enter(ours[1], FOOTING)).toBe(true)
    // exe: objects/door-scan.md, 0x46CA50 — capacity equal to the count is full.
    expect(indoors.reachable(ours[2]), 'a full pillbox offered').toBeNull()
    // …and the enemy is turned away from it on both counts.
    expect(indoors.reachable(theirs[0])).toBeNull()
  })

  test('once the enemy is out it is free again', { tag: '@nodata' }, () => {
    const { indoors, ours, theirs } = field([PILLBOX])
    indoors.enter(theirs[0], FOOTING)
    expect(indoors.reachable(ours[0])).toBeNull()
    indoors.leave(theirs[0])
    // exe: objects/door-scan.md, 0x43F910 — the holder is whoever is in it NOW.
    expect(indoors.reachable(ours[0])?.id).toBe(PILLBOX.id)
  })

  test('a VEHICLE the other side is in is refused the same way', { tag: '@nodata' }, () => {
    const carry = record(1, 'CARRY', 0, 0)
    const { indoors, ours, theirs } = field([carry])
    indoors.enter(theirs[0], FOOTING)
    // exe: objects/door-scan.md, 0x46C7E8 and 0x46C816 — the vehicle scan calls the
    // same 0x43F910, and the vehicle keeps its occupant list at the same +0x80.
    expect(indoors.reachable(ours[0]), 'an enemy carrier offered').toBeNull()
  })
})

test.describe('the reach is the exe scan’s', () => {
  /** One pig of side 0 at (x, z), facing `heading`, `up` above the ground. */
  const standing = (x: number, heading: number, z = 0, up = 0): { indoors: Indoors; pig: Pig } => {
    const { indoors, ours } = field([PILLBOX], 1, 1)
    const pig = ours[0]
    pig.position = { x, y: -up, z }
    pig.heading = heading
    return { indoors, pig }
  }

  test('inside the 256 square it needs no facing', { tag: '@nodata' }, () => {
    // exe: objects/door-scan.md, 0x46CA90 and 0x46CAA8 — |dx| < 0x100 and |dz| <
    // 0x100, positions on positions.
    expect(NEAR_SQUARE).toBe(256)
    // Facing +x, the pillbox behind him.
    const inside = standing(255, FACING_PLUS_X)
    expect(inside.indoors.reachable(inside.pig), 'inside the square, facing away').not.toBeNull()
    const edge = standing(256, FACING_PLUS_X)
    expect(edge.indoors.reachable(edge.pig), 'on the edge of the square, facing away').toBeNull()
    const corner = standing(255, FACING_PLUS_X, 255)
    expect(corner.indoors.reachable(corner.pig), 'both axes inside').not.toBeNull()
    const oneOut = standing(100, FACING_PLUS_X, 256)
    expect(oneOut.indoors.reachable(oneOut.pig), 'one axis out, facing away').toBeNull()
  })

  test('outside it the pig must face the building within 45°', { tag: '@nodata' }, () => {
    // exe: objects/door-scan.md, 0x46CB09 — |yaw − bearing| < 0x200 of 4096.
    expect(DOOR_ARC).toBeCloseTo(Math.PI / 4, 12)
    const degree = Math.PI / 180
    const facing = standing(600, FACING_MINUS_X)
    expect(facing.indoors.reachable(facing.pig), 'facing it').not.toBeNull()
    const within = standing(600, FACING_MINUS_X + 44 * degree)
    expect(within.indoors.reachable(within.pig), '44° off').not.toBeNull()
    const past = standing(600, FACING_MINUS_X - 46 * degree)
    expect(past.indoors.reachable(past.pig), '46° off').toBeNull()
  })

  test('nothing 1024 or further away, height included', { tag: '@nodata' }, () => {
    // exe: objects/door-scan.md, 0x46C90B and 0x46CA41 — the nearest-so-far starts
    // at 0x400 and a distance not under it is skipped; 0x44E850 is the straight
    // line through all three axes.
    expect(SCAN_RANGE).toBe(1024)
    const near = standing(1023, FACING_MINUS_X)
    expect(near.indoors.reachable(near.pig), '1023 away').not.toBeNull()
    const far = standing(1024, FACING_MINUS_X)
    expect(far.indoors.reachable(far.pig), '1024 away').toBeNull()
    // 1000 along and 300 up is 1044 through the air.
    const above = standing(1000, FACING_MINUS_X, 0, 300)
    expect(above.indoors.reachable(above.pig), 'out of range through the air').toBeNull()
  })

  test('of two in reach the nearer wins, and one out of reach is passed over', { tag: '@nodata' }, () => {
    const objects = [record(1, 'SHELTER', 0, 0), record(2, 'SHELTER', 0, 300)]
    const { indoors, ours } = field(objects, 1, 1)
    const pig = ours[0]
    // exe: objects/door-scan.md, 0x46CB10 — a building taken lowers the bar to its
    // own distance, so a later one must be nearer still.
    pig.position = { x: 100, y: 0, z: 100 }
    expect(indoors.reachable(pig)?.id, 'nearer the first').toBe(1)
    pig.position = { x: 100, y: 0, z: 200 }
    expect(indoors.reachable(pig)?.id, 'nearer the second').toBe(2)
    // Facing away from the nearer one, outside its square: the farther one he
    // faces is the door.
    const apart = field([record(1, 'SHELTER', 0, 0), record(2, 'SHELTER', 1300, 0)], 1, 1)
    const walker = apart.ours[0]
    walker.position = { x: 600, y: 0, z: 0 }
    walker.heading = FACING_PLUS_X
    expect(apart.indoors.reachable(walker)?.id).toBe(2)
  })
})
