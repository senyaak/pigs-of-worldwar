// PHASE 002 (domain) — A BUILDING IS BROKEN. Pure.
//
// `[exe]` `objects/buildings.md` § It takes blast damage, and it breaks, in the
// disasm repo: a blast reaches a building through its own contact handler
// (0x4406B0), counts its health down (TakeDamage 0x43F6C0), and at under a point
// the building goes — its own bang and blast (the dead arm 0x43FE48), its pigs put
// out first (the finish 0x43F660 → 0x46A5B0). lib/game/wreck.ts and the
// buildings' half of `burst` (lib/game/blast.ts).

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import type { BlastWorld } from '../src/lib/game/blast'
import { blastReach } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createHulls } from '../src/lib/game/hullDamage'
import { createIndoors } from '../src/lib/game/indoors'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { createEffectField } from '../src/lib/game/effectField'
import { STREAMER_TRAIL } from '../src/lib/game/streamers'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import {
  createWrecks,
  hurtsBuildings,
  ringsMetal,
  setOutSpot,
  wreckCharge,
  wreckablesOf
} from '../src/lib/game/wreck'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

/** A grenade's own charge: thirty points at the core (lib/game/grenade.ts, row 19). */
const GRENADE = { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024), effect: 0x54, force: 2600 }

/** A record of this model at (x, 100 up, z), its field 12 as given — 255 is "use the
 * row" (`objects/name-table.md` § A record may carry its own health). */
const record = (id: number, name: string, x: number, z: number, field12 = 255): MapObject => {
  const fields = new Array<number>(31).fill(0)
  fields[12] = field12
  return {
    id,
    name,
    type: 0,
    x,
    // Its elevation, up-positive: game space has it at −100.
    y: 100,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    box: { x: 512, y: 512, z: 512 },
    contents: null,
    fields
  } as unknown as MapObject
}

test('the blast a building goes up in is the dead arm\'s table', { tag: '@nodata' }, () => {
  // exe: objects/buildings.md § The update's dead arm — the switch through 0x440094:
  // each arm raises an effect of its own id, radius and force, and 0xA00 damage.
  const want: [number, number, number, number][] = [
    [1, 0x43, 2048, 4000], // BIG_GUN, 0x43FF05
    [2, 0x42, 512, 800], // M_TENT1, 0x43FF3E
    [3, 0x42, 512, 800], // M_TENT2, the same arm
    [4, 0x43, 1536, 2000], // PILLBOX, 0x43FF6E
    [5, 0x42, 1024, 1000], // SHELTER, 0x43FF9C
    [6, 0x42, 512, 400] // TENT_S, 0x43FFCC
  ]
  for (const [kind, effect, radius, force] of want) {
    const charge = wreckCharge(kind)
    expect(charge.effect, `kind ${kind}`).toBe(effect)
    expect(charge.reach, `kind ${kind}`).toBe(blastReach(radius))
    expect(charge.force, `kind ${kind}`).toBe(force)
    // exe: 0xA00 pushed by every arm — twenty points.
    expect(charge.damage, `kind ${kind}`).toBe(0xa00)
    // exe: the bang is the dead arm's own E_1 (0x43FEE5); the effect plays nothing.
    expect(charge.quiet, `kind ${kind}`).toBe(true)
  }
})

test('a building\'s health is its row, or its record\'s own field 12', { tag: '@nodata' }, () => {
  const all = wreckablesOf([
    record(1, 'TENT_S', 0, 0),
    record(2, 'BIG_GUN', 0, 0),
    // GENMUD's PILLBOX carries 25 in field 12 (lib/game/provingSources.ts).
    record(3, 'PILLBOX', 0, 0, 25),
    record(4, 'TREEG', 0, 0)
  ])
  // exe: the row at 0x4C2E08 (0x43F1CE) — TENT_S 3200 and BIG_GUN 25600, in 128ths.
  expect(all.map((one) => [one.id, one.health])).toEqual([
    [1, 25],
    [2, 200],
    // exe: the loader's common tail writes field12 << 7 over it (0x4A6179..0x4A61AA).
    [3, 25]
  ])
})

test('a gas or a heal passes a building by; every other blast reaches it', { tag: '@nodata' }, () => {
  // exe: 0x4406C8..0x4406E8 — ids 0x41..0x63, less 0x5C..0x61.
  expect(hurtsBuildings(0x54)).toBe(true) // a grenade
  expect(hurtsBuildings(0x59)).toBe(true) // TNT
  expect(hurtsBuildings(0x41)).toBe(true)
  expect(hurtsBuildings(0x63)).toBe(true)
  expect(hurtsBuildings(0x5b)).toBe(true)
  expect(hurtsBuildings(0x62)).toBe(true)
  for (const id of [0x5c, 0x5d, 0x5e, 0x5f, 0x60, 0x61, 0x40, 0x64, 0x3e]) expect(hurtsBuildings(id), `id ${id}`).toBe(false)
})

test('a big gun and a pillbox clang on half the blows, the rest never', { tag: '@nodata' }, () => {
  // exe: 0x44070A..0x4407BA — kind − 1 of 0 or 3, and I_METAL when rand & 1 is clear.
  const draws: number[] = []
  const roll = (value: number) => () => {
    draws.push(value)
    return value
  }
  expect(ringsMetal(1, roll(0.25))).toBe(true)
  expect(ringsMetal(4, roll(0.25))).toBe(true)
  expect(ringsMetal(1, roll(0.75))).toBe(false)
  expect(ringsMetal(4, roll(0.75))).toBe(false)
  // …and the tents and the shelter draw nothing at all: the kind test comes first.
  for (const kind of [2, 3, 5, 6]) expect(ringsMetal(kind, roll(0.25))).toBe(false)
  expect(draws).toEqual([0.25, 0.25, 0.75, 0.75])
})

test('a pig is put out toward the middle of the map, 64..127 along and up', { tag: '@nodata' }, () => {
  // exe: 0x46A5B0 — the bearing to (0, 0, 0) turned by (rand & 0x3FF) − 0x200,
  // 0x40 + (rand & 0x3F) along it, and 0x40 + (rand & 0x3F) up, in that order.
  const from = { x: 4000, y: -200, z: 0 }
  const ends = [0, 0.999999]
  for (const a of ends) {
    for (const b of ends) {
      for (const c of ends) {
        const draws = [a, b, c]
        const spot = setOutSpot(from, () => draws.shift()!)
        const dx = spot.x - from.x
        const dz = spot.z - from.z
        const step = Math.hypot(dx, dz)
        expect(step).toBeGreaterThanOrEqual(64 - 1e-6)
        expect(step).toBeLessThanOrEqual(127 + 1e-6)
        // Toward the middle, which is −x from here, within 45°.
        expect(dx).toBeLessThan(0)
        expect(Math.abs(dz)).toBeLessThanOrEqual(Math.abs(dx) + 1e-6)
        // Up is −Y in game space.
        expect(from.y - spot.y).toBeGreaterThanOrEqual(64)
        expect(from.y - spot.y).toBeLessThanOrEqual(127)
        // …facing the way it was moved.
        expect(Math.sin(spot.heading) * step).toBeCloseTo(dx, 6)
        expect(Math.cos(spot.heading) * step).toBeCloseTo(dz, 6)
      }
    }
  }
})

/** Two pigs and one building at (3000, −100, 0): `inside` sits in it. */
const field = (name: string, random: Random = seeded(7)): {
  inside: Pig
  outside: Pig
  world: BlastWorld
  indoors: ReturnType<typeof createIndoors>
  events: BattleEvent[]
  flung: Map<number, number>
} => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['in', 'out'] }],
    spawns: [
      { x: 3000, z: 0, heading: 0 },
      { x: 3000, z: 3000, heading: 0 }
    ]
  })
  const [inside, outside] = game.players[0].pigs
  inside.health = 100
  outside.health = 100
  const objects = [record(9, name, 3000, 0)]
  const indoors = createIndoors(objects, emit, () => 0)
  // The footing it walked in on is not read by a wreck: the finish puts it out
  // where it sits, not back on its doorstep.
  indoors.seat(inside, indoors.all()[0], { x: 3000, y: 0, z: 0, heading: 0 } as never)
  const flung = new Map<number, number>()
  const pigs = (): Pig[] => [inside, outside]
  const world: BlastWorld = {
    pigs,
    targets: [],
    present: () => true,
    training: false,
    fling: (pig, velocity) => {
      flung.set(pig.id, Math.hypot(velocity.vx, velocity.vy, velocity.vz))
    },
    buildings: createWrecks({
      objects,
      pigs,
      random,
      inside: (pig) => indoors.inside(pig) !== null,
      firing: () => false,
      mounts: () => indoors.all(),
      evict: (id) => indoors.remove(id),
      setDown: (pig, origin) => {
        pig.position = { x: origin.x, y: origin.y + pig.body.footOffset, z: origin.z }
      },
      hulls: createHulls({ objects, mounts: () => indoors.all() }, emit),
      // No ambient airship in this sky (lib/game/ambientAirships.ts).
      ambient: { standing: () => [], blasted: () => {} },
      revive: () => {},
      patches: SHIPPED_PATCHES
    }, emit)
  }
  return { inside, outside, world, indoors, events, flung }
}

test('a blast short of its health leaves it standing, its number printed', { tag: '@nodata' }, () => {
  const { world, events, inside } = field('BIG_GUN')
  burst({ x: 3000, y: -100, z: 0 }, GRENADE, world, (event) => events.push(event))
  // exe: TakeDamage 0x43F6CC takes the falloff off [+0x4C]; 200 − 30.
  expect(world.buildings!.standing.map((one) => one.health)).toEqual([170])
  // exe: 0x43F6D1 — the floating number at the building, over a point.
  const number = events.find((one) => one.kind === 'damaged' && one.structure === true)
  expect(number).toMatchObject({ kind: 'damaged', amount: 30, at: { x: 3000, y: -100, z: 0 } })
  expect(events.some((one) => one.kind === 'wrecked')).toBe(false)
  // exe: the gunner is out of the sweep (bit 0 of [body+0x44], 0x406A3F).
  expect(inside.health).toBe(100)
})

test('#677 a building is caught out to the radius past its own box', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § When it hits, 0x404200 — the record's box, 512 a side:
  // 1024 and 256 out along an axis, and on both axes at once, strictly.
  const left = (x: number, z: number): number[] => {
    const { world } = field('BIG_GUN')
    burst({ x: 3000 - x, y: -100, z }, GRENADE, world, () => {})
    return world.buildings!.standing.map((one) => one.health)
  }
  // Its box's corner radius is 443.4, so a grenade falls off over 955 on it
  // (0x48CC40..0x48CC4F): 11.93 of the thirty at 1279, cut (0x4406EF, 0x4406F4).
  expect(left(1279, 0)).toEqual([189])
  expect(left(1280, 0)).toEqual([200])
  // 1272 away on the diagonal, 12.10, and past no face by more than 644.
  expect(left(900, 900)).toEqual([188])
})

test('at its health it goes: its pigs out, then its own quiet blast catches them', { tag: '@nodata' }, () => {
  const { world, events, inside, outside, indoors, flung } = field('TENT_S')
  burst({ x: 3000, y: -100, z: 0 }, GRENADE, world, (event) => events.push(event))
  // exe: under a point left is dead (0x43F7A8): thirty off twenty-five.
  expect(world.buildings!.standing).toEqual([])
  const wrecked = events.findIndex((one) => one.kind === 'wrecked')
  expect(events[wrecked]).toEqual({ kind: 'wrecked', building: 9, at: { x: 3000, y: -100, z: 0 } })
  // …off the mounts, nobody in it any more (the finish, 0x43F68F).
  expect(indoors.all()).toEqual([])
  expect(indoors.inside(inside)).toBeNull()
  // exe: 0x46A5B0 — set out toward the middle (−x from here), 64..127 along.
  const step = Math.hypot(inside.position.x - 3000, inside.position.z)
  expect(step).toBeGreaterThanOrEqual(64)
  expect(step).toBeLessThanOrEqual(127)
  expect(inside.position.x).toBeLessThan(3000)
  // …and THEN its own blast: TENT_S's 0x42, quiet (0x43FFCC; 0x43FEE5 made the noise),
  // radius 0x200 and force 0x190 (the same arm, 0x43FFCC; lib/game/wreck.ts, `WRECK_BLAST`).
  const own = events.slice(wrecked).find((one) => one.kind === 'blasted')
  expect(own).toEqual({ kind: 'blasted', at: { x: 3000, y: -100, z: 0 }, effect: 0x42, radius: 0x200, force: 0x190, quiet: true })
  // The grenade never touched the pig inside; the wreck's twenty points at the
  // core did (exe: 0xA00, and the pig is in the 512 core at 64..127 out).
  expect(inside.health).toBe(80)
  // …and threw it, with the tent's own force (0x190) at the core.
  expect(flung.get(inside.id)).toBeGreaterThan(0)
  // A pig three thousand off is out of both.
  expect(outside.health).toBe(100)
})

test('#799 R1: with its blast it throws one grey streamer from its own position, its three draws next', { tag: '@nodata' }, () => {
  // One stream for the put-out and the effects, as the battle has one, and every
  // value it gave kept in order.
  const stream = seeded(7)
  const drawn: number[] = []
  const random: Random = () => {
    const value = stream()
    drawn.push(value)
    return value
  }
  const { world, events, inside } = field('TENT_S', random)
  const effects = createEffectField(random)
  let first = -1
  burst({ x: 3000, y: -100, z: 0 }, GRENADE, world, (event) => {
    events.push(event)
    if (event.kind !== 'streamerThrown') return
    first = drawn.length
    effects.streamer(event.at)
  })
  const spot = { x: 3000, y: -100, z: 0 }
  // exe: objects/buildings.md § The second effect is one streamer — the dead arm makes
  // its blast and then, at 0x440039, effect 2 at the building's own position.
  const wrecked = events.findIndex((one) => one.kind === 'wrecked')
  expect(events.slice(wrecked, wrecked + 3).map((one) => one.kind)).toEqual(['wrecked', 'blasted', 'streamerThrown'])
  expect(events[wrecked + 2]).toEqual({ kind: 'streamerThrown', at: spot })
  expect(events.filter((one) => one.kind === 'streamerThrown')).toHaveLength(1)
  // exe: effects/streamers.md § A broken building and a wrecked hull — ONE child, not
  // effect 3's three to seven (0x440039 pushes id 2, Init 0x4882BC).
  const thrown = effects.all().filter((one) => one.streamers.length > 0)
  expect(thrown).toHaveLength(1)
  expect(thrown[0].streamers).toHaveLength(1)
  const [one] = thrown[0].streamers
  expect(one.at).toEqual(spot)
  // exe: 0x48830F — the trail in the 0x4210 grey.
  expect(one.trail).toBe(STREAMER_TRAIL)
  // exe: 0x4882C1, 0x4882D6, 0x4882EC — its Init draws three, dx, up, dz, the first
  // three after the blast's (which draws none here, lib/game/blast.ts `announceBurst`).
  expect(first).toBeGreaterThanOrEqual(0)
  expect(one.lead.dx).toBe(Math.floor(drawn[first] * 0x320) - 0x190)
  expect(one.lead.dz).toBe(Math.floor(drawn[first + 2] * 0x320) - 0x190)
  // …up 200..399, the remake's Y-down taking it negative.
  expect(one.lead.dy).toBe(-(Math.floor(drawn[first + 1] * 0xc8) + 0xc8))
  // exe: the finish 0x43F660 runs after the update that made it, so the pig inside is
  // put out (0x46A5B0) on the three draws AFTER the streamer's.
  let next = first + 3
  const out = setOutSpot(spot, () => drawn[next++])
  expect(inside.position.x).toBeCloseTo(out.x, 6)
  expect(inside.position.z).toBeCloseTo(out.z, 6)
})

test('a building\'s blow is cut to whole points, as the pig\'s beside it is', { tag: '@nodata' }, () => {
  const { world, events, outside } = field('BIG_GUN')
  // Both 1024 from the burst, the gun on one side of it and the pig on the other.
  outside.position = { x: 5048, y: -100 + outside.body.footOffset, z: 0 }
  burst({ x: 4024, y: -100, z: 0 }, GRENADE, world, (event) => events.push(event))
  // exe: objects/buildings.md, 0x4406EF, 0x4406F4 — the falloff over the gun's own size,
  // 955 (0x48CC40..0x48CC4F), cut to whole points: 17.94 of the thirty is 17, off its 200.
  expect(world.buildings!.standing.map((one) => one.health)).toEqual([183])
  expect(events.find((one) => one.kind === 'damaged' && one.structure === true)).toMatchObject({ amount: 17 })
  // exe: weapons/fire/blast-range-and-rim.md, 0x477C4A — the pig's, over its 707, is 13.71
  // and cut the same.
  expect(outside.health).toBe(87)
})

test('a heal or a gas reaches no building', { tag: '@nodata' }, () => {
  const { world, events } = field('TENT_S')
  burst({ x: 3000, y: -100, z: 0 }, { ...GRENADE, effect: 0x5e }, world, (event) => events.push(event))
  expect(world.buildings!.standing.map((one) => one.health)).toEqual([25])
})

test('#438: a pig that went on from the building into a vehicle is put out from the hull', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const game = new Game({ players: [{ name: 'A', pigNames: ['in'] }], spawns: [{ x: 3000, z: 0, heading: 0 }] })
  const [pig] = game.players[0].pigs
  const objects = [record(9, 'TENT_S', 3000, 0), record(10, 'TANK', 6000, 0)]
  const indoors = createIndoors(objects, emit, () => 0)
  const [tent, tank] = indoors.all()
  indoors.seat(pig, tent, { x: 3000, y: 0, z: 0, heading: 0 } as never)
  indoors.goIn(pig, tank, { x: 3000, y: 0, z: 0, heading: 0 } as never)
  const wrecks = createWrecks({
    objects,
    pigs: () => [pig],
    random: seeded(7),
    inside: (one) => indoors.inside(one) !== null,
    firing: () => false,
    mounts: () => indoors.all(),
    evict: (id) => indoors.remove(id),
    setDown: (one, origin) => {
      one.position = { x: origin.x, y: origin.y + one.body.footOffset, z: origin.z }
    },
    hulls: createHulls({ objects, mounts: () => indoors.all() }, emit),
    // No ambient airship in this sky (lib/game/ambientAirships.ts).
    ambient: { standing: () => [], blasted: () => {} },
    revive: () => {},
    patches: SHIPPED_PATCHES
  }, emit)
  wrecks.finish({ id: 9, x: 3000, y: -100, z: 0 })
  // exe: objects/building-to-vehicle.md § Every reader of the building's list, the
  // finish 0x43F68F → 0x46A5B0 — the putter-out acts on `[pig+0x170]` now: off
  // the TANK and set down 64..127 from the hull, not from the tent.
  expect(indoors.inside(pig)).toBeNull()
  const step = Math.hypot(pig.position.x - 6000, pig.position.z)
  expect(step).toBeGreaterThanOrEqual(64)
  expect(step).toBeLessThanOrEqual(127)
})
