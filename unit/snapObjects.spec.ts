// What 34 HOMING MISSILE's target snaps onto when no pig is in reach: the
// snap's second pass over the object list (lib/game/snapObjects.ts), and the
// snap itself taking it (lib/game/targeting.ts, `snapTarget`). Pure, no
// Electron. The pig pass and the snap's own rules are unit/homing.spec.ts.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { pickupsOf } from '../src/lib/game/pickups'
import { snapObjects } from '../src/lib/game/snapObjects'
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
  fields[12] = 0xff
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
    const things = snapObjects({ buildings: [], breakables, pickups: pickupsOf(objects), height: () => 0 })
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
      return snapTarget(ORIGIN, [], snapObjects({ buildings: [], breakables, pickups: [], height: () => 0 }))
    }
    expect(at(1024).target).toEqual(ORIGIN)
    expect(at(1023).target.x).toBe(1023)
  })

  test('a pig within reach wins, a prop nearer to the point or not', { tag: '@nodata' }, () => {
    // exe: weapons/targeting.md § The snap, 0x497D45 — the object list is
    // walked only when the pig pass took nobody.
    const pigs = field({ x: 0, z: -1000 })
    const breakables = targetsOf([record('TREEG', 1, 100, 352, 0)])
    const snapped = snapTarget(ORIGIN, pigs, snapObjects({ buildings: [], breakables, pickups: [], height: () => 0 }))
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
    const things = snapObjects({ buildings: [], breakables, pickups: [], height: () => 0 })
    // exe: tutorial/ending.md § What ENDS a training mission — a dummy the
    // script still holds back is on the object list from load; and the second
    // pass tests the body type alone (0x497D67..0x497D84), not the placed flag.
    const dummy = breakables[0]
    expect(dummy.id).toBe(2)
    expect(snapTarget(ORIGIN, [], things).target).toEqual({ x: dummy.x, y: dummy.y, z: dummy.z })
  })
})
