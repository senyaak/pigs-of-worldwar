// PHASE 002 (domain) — the pigs that open the level INSIDE a building or a
// vehicle. Pure.
//
// `[exe]` `objects/getting-inside.md` § Some pigs start inside: a marker's field
// 28 bit 5 becomes the pig's `[+0x3C0]`, and the loader's tail (0x4A6842) calls
// 0x47D4E0, which seats every such pig in the nearest mount nearer than 4096 —
// buildings asked before vehicles, only a strictly nearer one replacing the
// best, and no capacity or side test.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { createIndoors } from '../src/lib/game/indoors'
import { START_REACH, seatAtStart, startingMount } from '../src/lib/game/startInside'
import { mapSpawns } from '../src/lib/game/spawns'
import { mapSquads } from '../src/lib/game/muster'
import { DropLift } from '../src/lib/game/parachute'
import { startsHidden } from '../src/lib/game/hide'
import { UNLIMITED } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import type { MapObject } from '../src/lib/formats/pog'
import type { BattleEvent } from '../src/lib/game/events'
import type { LocomotionState } from '../src/lib/game/locomotion'
import type { Pig } from '../src/lib/game/game'
import type { Team } from '../src/lib/game/teams'
import { freshRotations } from '../src/lib/game/voiceRotations'

/** A mount at (x, 0, z) whose box is centred on the ground plane, so the
 * distance to a pig standing at height 0 is the flat one. */
const mount = (id: number, name: string, x: number, z = 0): MapObject =>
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

/** A vehicle at (x, 0, z) whose BODY is on the ground plane: what the scan
 * measures to is the body (0x47D652 reads `[[v+0x18]+4]`), which a ground hull
 * has half its depth, 96, over its box's bottom (lib/game/mountCentre.ts). */
const vehicle = (id: number, name: string, x: number, z = 0): MapObject => ({
  ...mount(id, name, x, z),
  y: 352 / 2 - 96
})

/** A spawn marker of the machine's side (field 28 bit 0 clear), with field 28's
 * bit 5 set or not. */
const marker = (id: number, inside: boolean, flags = 0x100): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = inside ? 0x20 : 0
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id * 100,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags,
    contents: null,
    fields
  } as unknown as MapObject
}

const FOOTING = (pig: Pig): LocomotionState =>
  ({ x: pig.position.x, y: pig.position.y, z: pig.position.z, heading: pig.heading }) as unknown as LocomotionState

/** Pigs standing where `at` says, the first `marked` of them asked to start inside. */
const field = (objects: MapObject[], at: { x: number; z: number }[], marked = at.length) => {
  const events: BattleEvent[] = []
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, k) => `p${k}`) }],
    spawns: at.map((one, k) => ({ ...one, heading: 0, startsInside: k < marked }))
  })
  const indoors = createIndoors(objects, (event) => events.push(event), () => 0)
  const pigs = game.players[0].pigs
  seatAtStart(pigs, game.startingInside, indoors, FOOTING)
  return { pigs, indoors, events }
}

test('the reach is 4096 — the sweep\'s best distance starts there', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, 0x47D584 — `mov ebp, 0x1000`
  expect(START_REACH).toBe(4096)
})

test('a marked pig boards a mount within 4096, and not one at 4096 or beyond', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, 0x47D4E0 — the sweep; 0x47D633 replaces the
  // best only on a strictly smaller distance, so 4096 itself is out.
  const near = field([mount(1, 'PILLBOX', 4095)], [{ x: 0, z: 0 }])
  expect(near.indoors.inside(near.pigs[0])?.id).toBe(1)
  const at = field([mount(1, 'PILLBOX', 4096)], [{ x: 0, z: 0 }])
  expect(at.indoors.inside(at.pigs[0])).toBeNull()
  const far = field([mount(1, 'PILLBOX', 6000)], [{ x: 0, z: 0 }])
  expect(far.indoors.inside(far.pigs[0])).toBeNull()
  // …and one left out stays on its marker (0x47D767 clears the byte and goes on).
  expect(far.pigs[0].position).toEqual({ x: 0, y: 0, z: 0 })
})

test('of two in reach the NEAREST is boarded, whichever comes first', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, 0x47D4E0 — the nearest within 4096.
  const one = field([mount(1, 'PILLBOX', 3000), mount(2, 'BIG_GUN', -1000)], [{ x: 0, z: 0 }])
  expect(one.indoors.inside(one.pigs[0])?.id).toBe(2)
  const other = field([mount(1, 'PILLBOX', 1000), mount(2, 'BIG_GUN', -3000)], [{ x: 0, z: 0 }])
  expect(other.indoors.inside(other.pigs[0])?.id).toBe(1)
})

test('the height counts: the distance is the straight line through all three', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, 0x44E850 — the square root of the three
  // squared differences. 3000 across and 3000 down is 4242, past the reach.
  const from = { x: 0, y: -3000, z: 0 }
  const indoors = createIndoors([mount(1, 'PILLBOX', 3000)], () => {}, () => 0)
  expect(startingMount(from, indoors.all())).toBeNull()
  expect(startingMount({ x: 0, y: 0, z: 0 }, indoors.all())?.id).toBe(1)
})

test('a vehicle is boarded too, and a building wins a tie with one', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md — the buildings are walked first
  // (0x47D577..0x47D63E), then the vehicles (0x47D644..0x47D70D), and only a
  // strictly smaller distance replaces the best (0x47D702).
  const tank = field([vehicle(1, 'TANK', 2000)], [{ x: 0, z: 0 }])
  expect(tank.indoors.inside(tank.pigs[0])?.mount).toBe('vehicle')
  // The vehicle stands first in the record order and at the same distance.
  const tie = field([vehicle(1, 'TANK', 2000), mount(2, 'PILLBOX', -2000)], [{ x: 0, z: 0 }])
  expect(tie.indoors.inside(tie.pigs[0])?.id).toBe(2)
  // …and a nearer vehicle still beats a building.
  const nearer = field([vehicle(1, 'TANK', 1999), mount(2, 'PILLBOX', -2000)], [{ x: 0, z: 0 }])
  expect(nearer.indoors.inside(nearer.pigs[0])?.id).toBe(1)
})

test('no capacity test, no clip: two marked pigs share a one-pig tent, unannounced', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md § The sweep — neither 0x43F7F0 nor 0x49A320
  // reads the capacity, which only the door scan does (0x46CA50); there is no
  // clip and no glide. TENT_S holds one (lib/game/buildings.ts).
  const { pigs, indoors, events } = field([mount(1, 'TENT_S', 500)], [{ x: 0, z: 0 }, { x: 100, z: 0 }])
  expect(pigs.map((pig) => indoors.inside(pig)?.id)).toEqual([1, 1])
  expect(indoors.occupants(1)).toBe(2)
  expect(events).toEqual([])
  // Seated at the mount's own middle, where the building's update puts an
  // occupant (0x4400B0).
  expect([pigs[0].position.x, pigs[0].position.z]).toEqual([500, 0])
})

test('a pig its marker did not mark stays out, however near', { tag: '@nodata' }, () => {
  const { pigs, indoors } = field([mount(1, 'PILLBOX', 300)], [{ x: 0, z: 0 }, { x: 10, z: 0 }], 1)
  expect(indoors.inside(pigs[0])?.id).toBe(1)
  expect(indoors.inside(pigs[1])).toBeNull()
})

test('the marker bit is field 28 bit 5, and it reaches the pig', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, 0x4A5D0F — bit 5 of field 28 saved;
  // 0x466B14 writes it on a machine-side pig.
  const objects = [marker(1, true), marker(2, false)]
  expect(mapSpawns(objects).map((spawn) => spawn.startsInside)).toEqual([true, false])
  const teams: Team[] = [{ name: 'A', pigNames: ['ONE', 'TWO'] }]
  const [squad] = mapSquads(objects, teams, [])
  expect(squad.spawns.map((at) => at.startsInside)).toEqual([true, false])
  const game = new Game({ players: [{ name: 'A', pigNames: squad.pigNames }], spawns: squad.spawns })
  expect([...game.startingInside]).toEqual([game.players[0].pigs[0].id])
})

test('…the player\'s own marker carries it to whichever roster pig stands there', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md — one player, a map under the GEN sets: the
  // pass reads the byte of the marker the pig was put on (0x4A6759, 0x4A6768).
  const player = (id: number, inside: boolean): MapObject => {
    const one = marker(id, inside)
    one.fields[28] |= 1
    return one
  }
  const objects = [player(1, false), player(2, true), marker(3, false, 0x200)]
  const own = { name: 'MINE', pigs: [{ name: 'X', pigClass: 0, rotations: freshRotations(), identity: 0, origin: 0 }, { name: 'Y', pigClass: 12, rotations: freshRotations(), identity: 1, origin: 0 }] }
  const [ours] = mapSquads(objects, [{ name: 'A', pigNames: ['A'] }, { name: 'B', pigNames: ['B'] }], [], own)
  expect(ours.spawns.map((at) => at.startsInside)).toEqual([false, true])
})

test('a pig that starts inside is not dropped under a canopy', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md — no shipped marker with bit 5 carries the
  // parachute bit (`start-inside.py`), so it is never one that drops, even with
  // the bit; a flagged marker beside it still drops by its own bit
  // (parachute/drop-heights.md, 0x4A60C0 — a computer marker, the
  // constructor's lift).
  const objects = [marker(1, true, 0x100 | 0x40), marker(2, false, 0x100 | 0x40)]
  const [squad] = mapSquads(objects, [{ name: 'A', pigNames: ['ONE', 'TWO'] }], [])
  expect(squad.spawns.map((at) => at.drop)).toEqual([undefined, DropLift.Built])
})

test('the machine\'s spy that starts inside is NOT disguised at the start', { tag: '@nodata' }, () => {
  // exe: weapons/espionage.md, objects/getting-inside.md — the auto-hide sweep
  // (0x47D790) skips a pig whose `[+0x3C0]` is set (0x47D7AB). The commandos of
  // BRIDGE and the hero of KEEP hold HIDE and start inside.
  const spy = { carrying: [{ skill: SKILL.HIDE, amount: UNLIMITED }] } as unknown as Pig
  expect(startsHidden(spy, true, false)).toBe(true)
  expect(startsHidden(spy, true, true)).toBe(false)
})
