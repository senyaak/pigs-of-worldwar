// What 34 HOMING MISSILE's target snaps onto when no pig is in reach: the
// snap's second pass over the object list (lib/game/snapObjects.ts), and the
// snap itself taking it (lib/game/targeting.ts, `snapTarget`). Pure, no
// Electron. The pig pass and the snap's own rules are unit/homing.spec.ts.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { snapObjects } from '../src/lib/game/snapObjects'
import { createIndoors } from '../src/lib/game/indoors'
import { createHide } from '../src/lib/game/hide'
import { FIRE_FUSE } from '../src/lib/game/shot'
import type { Decoy, Hides } from '../src/lib/game/hide'
import { NO_POSE } from '../src/lib/game/pose'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { HEIGHT_SCALE } from '../src/lib/game/terrain'
import { snapTarget } from '../src/lib/game/targeting'
import { targetsOf } from '../src/lib/game/targets'

/** A record of `name` standing at (x, elevation, z). */
const record = (name: string, id: number, x: number, elevation: number, z: number): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[1] = elevation
  fields[2] = z
  fields[3] = id
  fields[8] = 4
  fields[9] = 4
  fields[10] = 4
  fields[12] = 0xff
  return objectFromFields(name, fields)
}

/** A health crate on the ground at (x, z): type 67, field 14 = 19 and a
 * weapon byte of 0xFF (lib/formats/pog.ts, lib/game/pickups.ts). */
const crate = (id: number, x: number, z: number): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[2] = z
  fields[3] = id
  fields[7] = 67
  fields[8] = 2
  fields[9] = 2
  fields[10] = 2
  fields[14] = 19
  fields[15] = -256
  fields[16] = 20
  return objectFromFields('CRATE1', fields)
}

/** Pigs standing at these points, on flat ground. */
const field = (...at: { x: number; z: number }[]): Pig[] => {
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `pig${i}`) }],
    spawns: at.map(({ x, z }) => ({ x, z, heading: 0, pigClass: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

const ORIGIN = { x: 0, y: 0, z: 0 }

test.describe('R1 the snap’s second pass takes breakable props too', () => {
  test('no pig in reach: the nearest prop, flat and strictly within 1024, takes the target at its own position', { tag: '@nodata' }, () => {
    // A tree 300 off, a crate 600 off, a pig 5000 off.
    const tree = record('TREEG', 1, 300, 352, 0)
    const objects = [tree, crate(2, 0, 600)]
    const breakables = targetsOf(objects)
    expect(breakables).toHaveLength(1)
    const things = snapObjects({ buildings: [], breakables, decoys: [], pickups: sceneryOf(objects).listed(), heldAt: () => null, height: () => 0 })
    const snapped = snapTarget(ORIGIN, field({ x: 5000, z: 0 }), things)
    // exe: weapons/targeting.md § The snap, 0x497D67..0x497D84 — the second
    // pass takes body type 0x135A BREAKABLE beside 0x1358, 0x1359 and 0x135B,
    // by the same flat distance and nearest rule, and the target becomes that
    // object's position: the record's own (lib/game/targets.ts, game space).
    expect(snapped.pig).toBeNull()
    expect(snapped.target).toEqual({ x: breakables[0].x, y: breakables[0].y, z: breakables[0].z })
    expect(snapped.target.x).toBe(300)
  })

  test('a prop at exactly 1024 is not taken; one a unit nearer is', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap — the second pass takes "the same
    // strict test" as the pig pass against the reach, 0x400 to start
    // (0x497B59); its own `jge` is at 0x497E23.
    const at = (x: number) => {
      const breakables = targetsOf([record('BUSH2', 1, x, 0, 0)])
      return snapTarget(ORIGIN, [], snapObjects({ buildings: [], breakables, decoys: [], pickups: [], heldAt: () => null, height: () => 0 }))
    }
    expect(at(1024).target).toEqual(ORIGIN)
    expect(at(1023).target.x).toBe(1023)
  })

  test('a pig within reach wins, a prop nearer to the point or not', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap, 0x497D45 — the object list is
    // walked only when the pig pass took nobody.
    const pigs = field({ x: 0, z: -1000 })
    const breakables = targetsOf([record('TREEG', 1, 100, 352, 0)])
    const snapped = snapTarget(ORIGIN, pigs, snapObjects({ buildings: [], breakables, decoys: [], pickups: [], heldAt: () => null, height: () => 0 }))
    expect(snapped.pig).toBe(pigs[0])
  })

  test('a broken prop, gone from the list, is not taken; one the script holds back is', { tag: '@nodata' }, () => {
    // The dummy is one of CAMP's held back: field 14 = 23, off the map until
    // the script puts it there (lib/game/script.ts).
    const heldBack = record('DUMMY', 2, 0, 0, 700)
    heldBack.fields[14] = 23
    const breakables = targetsOf([record('TREEG', 1, 100, 352, 0), heldBack])
    // A blow that breaks one splices it out of the shared list
    // (lib/game/training.ts) — exe: anim/moment-sounds.md § A thing breaking,
    // 0x48DBA0 flags it and the world step deletes it (0x4A8985..0x4A899F),
    // off the object list.
    breakables.splice(0, 1)
    const things = snapObjects({ buildings: [], breakables, decoys: [], pickups: [], heldAt: () => null, height: () => 0 })
    // exe: tutorial/ending.md § What ENDS a training mission — a dummy the
    // script still holds back is on the object list from load; and the second
    // pass tests the body type alone (0x497D67..0x497D84), not the placed flag.
    const dummy = breakables[0]
    expect(dummy.id).toBe(2)
    expect(snapTarget(ORIGIN, [], things).target).toEqual({ x: dummy.x, y: dummy.y, z: dummy.z })
  })
})

/** The map's crates and what the battle makes, on flat ground at height 0 —
 * on the training ground when `training` says so, the one map whose crates the
 * script holds back (script/notes.md, 0x4A5C2A). */
const sceneryOf = (objects: MapObject[], training = false): Scenery => {
  const [acting] = field({ x: 9000, z: 9000 })
  return createScenery(
    objects,
    training,
    false,
    () => acting,
    () => {
      throw new Error('nothing drops in under a canopy here')
    },
    () => 0,
    () => 0,
    () => {},
    () => false
  )
}

/** The snap's candidates as the battle hands them over (lib/game/battle/core.ts). */
const candidatesOf = (objects: MapObject[], scenery: Scenery = sceneryOf(objects), decoys: readonly Decoy[] = []) =>
  snapObjects({
    buildings: createIndoors(objects, () => {}, () => 0).all(),
    breakables: targetsOf(objects),
    decoys,
    pickups: scenery.listed(),
    heldAt: (id) => scenery.heldAt(id),
    height: () => 0
  })

test.describe('R1 of two candidates at one flat distance, the snap takes the one the exe made first', () => {
  // exe: weapons/targeting.md § The snap, 0x497E23 — the object pass's test is
  // a strict `jge`, so one exactly as near as the best so far does not replace
  // it, and the walk runs from the list's head; the list is in creation order,
  // its one insert the base constructor 0x4A7DB0 appending, and a map's objects
  // are made in POG record order whatever their class (objects/load-order.md).
  test('a prop and a crate 500 off: the lower record wins, in either order', { tag: '@nodata' }, () => {
    const propFirst = [record('TREEG', 1, 500, 352, 0), crate(2, 0, 500)]
    expect(snapTarget(ORIGIN, [], candidatesOf(propFirst)).target).toEqual({ x: 500, y: -352 * HEIGHT_SCALE, z: 0 })
    const crateFirst = [crate(1, 0, 500), record('TREEG', 2, 500, 352, 0)]
    expect(snapTarget(ORIGIN, [], candidatesOf(crateFirst)).target).toEqual({ x: 0, y: 0, z: 500 })
  })

  test('a building and a crate 500 off: the lower record wins, in either order', { tag: '@nodata' }, () => {
    const buildingFirst = [record('PILLBOX', 1, -500, 0, 0), crate(2, 0, 500)]
    expect(snapTarget(ORIGIN, [], candidatesOf(buildingFirst)).target.x).toBe(-500)
    const crateFirst = [crate(1, 0, 500), record('PILLBOX', 2, -500, 0, 0)]
    expect(snapTarget(ORIGIN, [], candidatesOf(crateFirst)).target).toEqual({ x: 0, y: 0, z: 500 })
  })

  test('a crate the battle makes loses a tie to every object of the map', { tag: '@nodata' }, () => {
    // exe: objects/load-order.md § So — anything made in the battle is
    // appended after every object the map placed, in the order it is made.
    const objects = [record('TREEG', 1, 600, 352, 0)]
    const scenery = sceneryOf(objects)
    scenery.handOut(7, 1, { x: -600, y: 0, z: 0 }, 0)
    expect(snapTarget(ORIGIN, [], candidatesOf(objects, scenery)).target.x).toBe(600)
  })

  test('UNCHANGED: a nearer candidate wins whatever its order', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap — the same nearest rule, the
    // order deciding only between two at the same flat distance (0x497E23).
    const objects = [crate(1, 0, 600), record('TREEG', 2, 599, 352, 0)]
    expect(snapTarget(ORIGIN, [], candidatesOf(objects)).target.x).toBe(599)
  })

  test('UNCHANGED: a pig in reach wins over every object', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap, 0x497D45 — the object list is
    // walked only when the pig pass took nobody.
    const pigs = field({ x: 0, z: -900 })
    const snapped = snapTarget(ORIGIN, pigs, candidatesOf([crate(1, 0, 100)]))
    expect(snapped.pig).toBe(pigs[0])
  })
})

test.describe('R2 a pickup the map script holds back is a candidate at its record’s spot', () => {
  /** One of CAMP's held-back crates: field 15's low byte a wait label
   * (script/held-crates.py), standing 96 up as a CRATE1 does. */
  const held = (id: number, x: number, z: number): MapObject => {
    const one = crate(id, x, z)
    one.fields[1] = 96
    one.fields[15] = -253 // high byte 0xFF, a health crate; low byte 3, the label it waits on
    return objectFromFields('CRATE1', one.fields)
  }

  test('a held-back crate, off the map, takes the target at its record’s x, y, z', { tag: '@nodata' }, () => {
    const objects = [held(1, 0, 700)]
    // On CAMP: only the training ground holds a crate back (0x4A5C2A).
    const scenery = sceneryOf(objects, true)
    expect(scenery.absent(1)).toBe(true)
    expect(scenery.remaining()).toHaveLength(0)
    // exe: script/notes.md § A held-back object is on the object list all the
    // time — the loader builds it at the record's x, y, z (0x4A5BD9..0x4A5BF6)
    // and the hide writes only the placed flag and the body's bit 0 (0x4A5C42);
    // weapons/targeting.md § The snap, 0x497D67 — the pass tests the body type
    // alone. The record's elevation in game space, as every record's.
    expect(snapTarget(ORIGIN, [], candidatesOf(objects, scenery)).target).toEqual({ x: 0, y: -96 * HEIGHT_SCALE, z: 700 })
  })

  test('…and stands at its record’s place in the order', { tag: '@nodata' }, () => {
    // exe: objects/load-order.md — held back or not, it is made in record
    // order; the tie goes to the first (0x497E23).
    const heldFirst = [held(1, 0, 700), record('TREEG', 2, 700, 352, 0)]
    expect(snapTarget(ORIGIN, [], candidatesOf(heldFirst)).target.z).toBe(700)
    const treeFirst = [record('TREEG', 1, 700, 352, 0), held(2, 0, 700)]
    expect(snapTarget(ORIGIN, [], candidatesOf(treeFirst)).target.x).toBe(700)
  })
})

/** HIDE as the battle wires it: the decoy numbered by the scenery's counter
 * (lib/game/engine.ts). No clips, so the disguise lands at the end of the press's fuse. */
const hidesOf = (scenery: Scenery, pigs: Pig[], objects: MapObject[] = []): Hides =>
  createHide({ pigs: () => pigs, objects, pickups: () => [], clips: [], claimId: () => scenery.claimId(), pose: NO_POSE, random: () => 0, training: false }, () => {})

test.describe('R1 (#607) a HIDE decoy is a candidate as a breakable', () => {
  // exe: weapons/targeting.md § The snap, 0x497D67..0x497D84 — the second pass
  // takes every body of type 0x135A; weapons/espionage.md and
  // objects/breakable-box.md — the decoy is a breakable built by 0x48D000
  // (the call 0x47D2F6), body type 0x135A (0x48D063), on the object list from
  // the base constructor (objects/load-order.md).

  test('its pig out of the pig pass, a decoy strictly within 1024 takes the target at its box’s centre', { tag: '@nodata' }, () => {
    const scenery = sceneryOf([])
    const [scout] = field({ x: 300, z: 0 })
    const hides = hidesOf(scenery, [scout])
    expect(hides.begin(scout)).toBe(true)
    hides.update(FIRE_FUSE)
    // Nothing disguisable near: CRATE4, the fallback (weapons/espionage.md).
    expect(hides.decoys()[0].model).toBe('CRATE4')
    // The pig pass is left out here so the second pass is seen alone.
    const snapped = snapTarget(ORIGIN, [], candidatesOf([], scenery, hides.decoys()))
    expect(snapped.pig).toBeNull()
    // exe: weapons/espionage.md § Where the decoy stands, 0x47D31B..0x47D3A6 —
    // the decoy's centre is the pig's box's floor plus its own half-height;
    // a CRATE4 is built 0xC0 tall (objects/breakable-box.md, arm 0x48D307), so
    // 96 over the soles, up being −y here.
    expect(snapped.target).toEqual({ x: 300, y: scout.position.y - 96, z: 0 })
  })

  test('a tree’s decoy stands as tall as its kind is built', { tag: '@nodata' }, () => {
    const scenery = sceneryOf([])
    const [scout] = field({ x: 0, z: 500 })
    const hides = hidesOf(scenery, [scout], [record('TREEP', 1, 0, 0, 900)])
    hides.begin(scout)
    hides.update(FIRE_FUSE)
    expect(hides.decoys()[0].model).toBe('TREEP')
    // exe: objects/breakable-box.md, arm 0x48D37C — TREEP is built 0x5C0
    // tall, its half 736; weapons/espionage.md § Where the decoy stands.
    expect(snapTarget(ORIGIN, [], candidatesOf([], scenery, hides.decoys())).target).toEqual({
      x: 0,
      y: scout.position.y - 736,
      z: 500
    })
  })

  test('UNCHANGED: the hidden pig itself, standing on its decoy, is taken first', { tag: '@nodata' }, () => {
    const scenery = sceneryOf([])
    const pigs = field({ x: 300, z: 0 })
    const hides = hidesOf(scenery, pigs)
    hides.begin(pigs[0])
    hides.update(FIRE_FUSE)
    // exe: weapons/targeting.md § The snap — the pig pass skips states 8 and
    // 1 alone (0x497B93..0x497BA5), not a hidden pig, and the object list is
    // walked only when it took nobody (0x497D45).
    const snapped = snapTarget(ORIGIN, pigs, candidatesOf([], scenery, hides.decoys()))
    expect(snapped.pig).toBe(pigs[0])
  })

  test('a shed disguise is no candidate', { tag: '@nodata' }, () => {
    const scenery = sceneryOf([])
    const [scout] = field({ x: 300, z: 0 })
    const hides = hidesOf(scenery, [scout])
    hides.begin(scout)
    hides.update(FIRE_FUSE)
    hides.reveal(scout.id)
    // exe: turns/top-of-turn-pass.md — the unhide marks the decoy finished
    // (0x47D3F4..0x47D408) and the world step deletes it, off the object list.
    expect(snapTarget(ORIGIN, [], candidatesOf([], scenery, hides.decoys())).target).toEqual(ORIGIN)
  })

  test('a tie: every object of the map wins over a decoy, and a decoy and a made crate go by which came first', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap, 0x497E23 — of two at one flat
    // distance the first on the list is kept; objects/load-order.md — what
    // the battle makes is appended after every object the map placed, in the
    // order it is made.
    const tree = [record('TREEG', 1, 600, 352, 0)]
    const withTree = sceneryOf(tree)
    const [left] = field({ x: -600, z: 0 })
    const treeHides = hidesOf(withTree, [left])
    treeHides.begin(left)
    treeHides.update(FIRE_FUSE)
    expect(snapTarget(ORIGIN, [], candidatesOf(tree, withTree, treeHides.decoys())).target.x).toBe(600)

    const crateFirst = sceneryOf([])
    crateFirst.handOut(7, 1, { x: 0, y: 0, z: 600 }, 0)
    const [early] = field({ x: -600, z: 0 })
    const lateHides = hidesOf(crateFirst, [early])
    lateHides.begin(early)
    lateHides.update(FIRE_FUSE)
    expect(snapTarget(ORIGIN, [], candidatesOf([], crateFirst, lateHides.decoys())).target).toEqual({ x: 0, y: 0, z: 600 })

    const decoyFirst = sceneryOf([])
    const [first] = field({ x: -600, z: 0 })
    const firstHides = hidesOf(decoyFirst, [first])
    firstHides.begin(first)
    firstHides.update(FIRE_FUSE)
    decoyFirst.handOut(7, 1, { x: 0, y: 0, z: 600 }, 0)
    expect(snapTarget(ORIGIN, [], candidatesOf([], decoyFirst, firstHides.decoys())).target.x).toBe(-600)
  })
})
