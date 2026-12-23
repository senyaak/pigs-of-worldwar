// PHASE 002 (domain) — A VEHICLE IS BROKEN, AND ITS DEATH THROES HURT. Pure.
//
// `[exe]` `objects/vehicle-wreck.md` in the disasm repo: every hurt goes through
// the vehicle's TakeDamage (0x49A1F0) and at under a point the hull is a wreck
// (0x49A2D8..0x49A2E4); a blast reaches it through `Vehicle::OnHit` (0x49C650) and a
// round through `Projectile::OnHit` (0x43832D); the hull's next update (0x49ABB9)
// bangs, raises its blast and finishes, and the finish (0x49A190) puts every pig
// inside out before that blast sweeps. lib/game/hullDamage.ts, lib/game/hullWreck.ts
// and the hulls' half of `burst` (lib/game/blast.ts).

import { test, expect } from '@playwright/test'

import { burst } from '../src/lib/game/blast'
import type { BlastWorld } from '../src/lib/game/blast'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import {
  blastOnHull,
  createHulls,
  hullHealthOf,
  isGroundHull,
  roundOnHull,
  takeDamage
} from '../src/lib/game/hullDamage'
import type { HullHealth } from '../src/lib/game/hullDamage'
import { HULL_WRECK, wreckHulls } from '../src/lib/game/hullWreck'
import { createIndoors } from '../src/lib/game/indoors'
import { mountCentre } from '../src/lib/game/mountCentre'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { createEffectField } from '../src/lib/game/effectField'
import { STREAMER_TRAIL } from '../src/lib/game/streamers'
import { createWrecks, setOutSpot } from '../src/lib/game/wreck'
import type { MapObject } from '../src/lib/formats/pog'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { terrain } from './fixture'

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
    y: 100,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    // Field 11's kind 0, a box (lib/game/obstacles.ts, `isSolid`).
    shape: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields
  } as unknown as MapObject
}

const hull = (health: number): HullHealth => ({ id: 1, kind: 3, health, wrecked: false })

test('a ground hull has 150 points, or its record\'s own field 12', { tag: '@nodata' }, () => {
  // exe: the stat table 0x4D94A0, 19200 for kinds 0..4 (the constructor, 0x49991D).
  expect(hullHealthOf(record(1, 'TANK', 0, 0), 3)).toBe(150 * DAMAGE_UNIT)
  expect(hullHealthOf(record(1, 'CARRY', 0, 0), 4)).toBe(150 * DAMAGE_UNIT)
  // exe: the loader's common tail writes field12 << 7 over it (0x4A6179..0x4A61AA);
  // GENMUD's AM_TANK carries 25 (objects/vehicle-health.py).
  expect(hullHealthOf(record(1, 'AM_TANK', 0, 0, 25), 1)).toBe(3200)
  // exe: the two flyers take the update's other arm (0x49AC5B, objects/airship.md).
  expect([0, 1, 2, 3, 4].every(isGroundHull)).toBe(true)
  expect(isGroundHull(5)).toBe(false)
  expect(isGroundHull(6)).toBe(false)
})

test('TakeDamage: the number over a point, and a wreck under one', { tag: '@nodata' }, () => {
  const one = hull(150 * DAMAGE_UNIT)
  // exe: 0x49A20E — the number floats when the amount is over 0x7F and quiet is not 1.
  expect(takeDamage(one, 0x80, false)).toBe(true)
  expect(takeDamage(one, 0x7f, false)).toBe(false)
  expect(takeDamage(one, 0x80, true)).toBe(false)
  expect(one.health).toBe(150 * DAMAGE_UNIT - 0x80 - 0x7f - 0x80)
  expect(one.wrecked).toBe(false)
  // exe: 0x49A2D8..0x49A2E4 — 0x7F or less left is zeroed and wrecked, whatever hurt it.
  const last = hull(0x80 + 0x7f)
  takeDamage(last, 0x80, true)
  expect(last).toMatchObject({ health: 0, wrecked: true })
  // exe: 0x49A1F8 — a wreck takes nothing, and shows nothing.
  expect(takeDamage(last, 0x1400, false)).toBe(false)
  expect(last.health).toBe(0)
})

test('what a blast takes off a hull is cut to whole points', { tag: '@nodata' }, () => {
  // exe: 0x49C69E — cdq; and edx,7F; add; sar 7; shl 7: the fraction dropped.
  expect(blastOnHull(0x1400)).toBe(0x1400)
  expect(blastOnHull(15.5 * DAMAGE_UNIT)).toBe(15 * DAMAGE_UNIT)
  expect(blastOnHull(15 * DAMAGE_UNIT - 1)).toBe(14 * DAMAGE_UNIT)
  expect(blastOnHull(DAMAGE_UNIT - 1)).toBe(0)
})

test('a round takes its row\'s whole damage off a hull, for the gun kinds only', { tag: '@nodata' }, () => {
  // exe: objects/vehicle-wreck.md § A bullet — row +0x0C at [kind·40 + 0x4C203C].
  const want: [number, number][] = [
    [6, 0xa00], // PISTOL, kind 0x0C, 0x4C221C
    [7, 0xa00], // RIFLE, 0x0D, 0x4C2244
    [8, 0x780], // 0x0E, 0x4C226C
    [11, 0x1400], // SNIPER RIFLE, 0x0F, 0x4C2294
    [9, 0x200], // 0x10, 0x4C22BC
    [10, 0x400], // 0x11, 0x4C22E4
    [12, 0x180], // 0x12, 0x4C230C
    [13, 0x180], // 0x13, 0x4C2334
    [14, 0x300], // 0x17, 0x4C23D4
    [17, 0], // MEDIC DART, 0x24, 0x4C25DC: nothing, and no heal
    [18, 0xa00], // TRANQUILLISER DART, 0x36, 0x4C28AC
    [45, 0x400], // HEAVY M-GUN, 0x2C, 0x4C271C
    [46, 0x200] // FLAME THROWER, 0x2D, 0x4C2744
  ]
  for (const [skill, damage] of want) expect(roundOnHull(skill), `skill ${skill}`).toBe(damage)
  // exe: 0x4382EB — a rocket's kind is not in the list; its blast reaches the hull instead.
  expect(roundOnHull(15)).toBeNull()
})

test('the blast a ground hull goes up in', { tag: '@nodata' }, () => {
  // exe: 0x49ACC3 — 0x487AD0(xy, z, 0x43, 0x800, 1, 0x5DC, 0x1400), damage 0x1400 at 0x49AC88.
  expect(HULL_WRECK.effect).toBe(0x43)
  expect(HULL_WRECK.reach).toBe(blastReach(0x800))
  expect(HULL_WRECK.force).toBe(1500)
  expect(HULL_WRECK.damage).toBe(40 * DAMAGE_UNIT)
  // exe: the bang is the arm's own E_1 (0x49AC56); id 0x43 plays nothing.
  expect(HULL_WRECK.quiet).toBe(true)
})

/** Two pigs and one hull at (3000, z 0): `inside` sits in it, `outside` far off. */
const field = (name: string, field12 = 255, random: Random = seeded(7)) => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['in', 'out'] }],
    spawns: [
      { x: 3000, z: 0, heading: 0 },
      { x: 3000, z: 5000, heading: 0 }
    ]
  })
  const [inside, outside] = game.players[0].pigs
  inside.health = 100
  outside.health = 100
  const objects = [record(9, name, 3000, 0, field12)]
  const indoors = createIndoors(objects, emit, () => 0)
  indoors.seat(inside, indoors.all()[0], { x: 3000, y: 0, z: 0, heading: 0 } as never)
  const flung = new Map<number, number>()
  const pigs = (): Pig[] => [inside, outside]
  const hulls = createHulls({ objects, mounts: () => indoors.all() }, emit)
  const world = {
    pigs,
    targets: [],
    present: () => true,
    training: false,
    fling: (pig: Pig, velocity: { vx: number; vy: number; vz: number }) => {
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
      hulls,
      // No ambient airship in this sky (lib/game/ambientAirships.ts).
      ambient: { standing: () => [], blasted: () => {} },
      revive: () => {},
      patches: SHIPPED_PATCHES
    }, emit)
  } satisfies BlastWorld
  const centre = mountCentre(indoors.all()[0])
  return { inside, outside, world, indoors, hulls, events, flung, centre, objects }
}

test('a blast short of its health: the number, the clang, nobody inside hurt', { tag: '@nodata' }, () => {
  const { world, hulls, events, inside, centre } = field('TANK')
  burst(centre, GRENADE, world, (event) => events.push(event))
  // exe: 0x49C6B1 — the falloff, whole at the core, through TakeDamage: 150 − 30.
  expect(hulls.standing().map((one) => one.hull.health)).toEqual([120 * DAMAGE_UNIT])
  // exe: 0x49A20E — the number at the hull.
  expect(events).toContainEqual({ kind: 'damaged', at: centre, amount: 30, structure: true })
  // exe: 0x49C744 — I_METAL on every blast that reaches it.
  expect(events).toContainEqual({ kind: 'clanged', at: centre })
  expect(events.some((one) => one.kind === 'wrecked')).toBe(false)
  // exe: the driver is out of the sweep (bit 0 of [body+0x44], 0x46A0ED; 0x406A3F).
  expect(inside.health).toBe(100)
})

test('#677 a hull is caught out to the radius past its own box, along it and beside it', { tag: '@nodata' }, () => {
  // exe: movement/box-sphere.md § When it hits, 0x404200 — the TANK's box, 352 along and
  // 192 across by half (0x499D1F): its arm clangs on every blast that reaches it (0x49C744).
  // A record of no yaw looks along z.
  const reached = (x: number, z: number): boolean => {
    const { world, events, centre } = field('TANK')
    burst({ x: centre.x - x, y: centre.y, z: centre.z + z }, GRENADE, world, (event) => events.push(event))
    return events.some((one) => one.kind === 'clanged')
  }
  const sides = [reached(0, 1024 + 351), reached(0, 1024 + 353), reached(1024 + 191, 0), reached(1024 + 193, 0)]
  expect(sides).toEqual([true, false, true, false])
})

test('a gas or a heal reaches no hull, and a blast out of reach neither', { tag: '@nodata' }, () => {
  const { world, hulls, events, centre } = field('TANK')
  // exe: 0x49C68A — ids 0x5C..0x61 return.
  burst(centre, { ...GRENADE, effect: 0x5e }, world, (event) => events.push(event))
  burst({ x: centre.x + 5000, y: centre.y, z: centre.z }, GRENADE, world, (event) => events.push(event))
  expect(hulls.standing().map((one) => one.hull.health)).toEqual([150 * DAMAGE_UNIT])
  expect(events.some((one) => one.kind === 'clanged')).toBe(false)
})

test('at its last point it goes on its next update: its pigs out, then forty points on them', { tag: '@nodata' }, () => {
  // GENMUD's AM_TANK: 25 points (field 12), so one grenade at the core breaks it.
  const { world, hulls, indoors, events, inside, outside, flung, centre } = field('AM_TANK', 25)
  burst(centre, GRENADE, world, (event) => events.push(event))
  // exe: 0x49A2DD — zeroed and wrecked, but the hull is still there until its update.
  expect(hulls.standing().map((one) => one.hull)).toEqual([{ id: 9, kind: 1, health: 0, wrecked: true }])
  expect(events.some((one) => one.kind === 'wrecked')).toBe(false)
  expect(indoors.inside(inside)).not.toBeNull()
  // exe: 0x49A1F8 — a second blast before the update takes nothing, but still clangs (0x49C744).
  const before = events.length
  burst(centre, GRENADE, world, (event) => events.push(event))
  expect(events.slice(before).filter((one) => one.kind === 'damaged' && one.structure === true)).toEqual([])
  expect(events.slice(before)).toContainEqual({ kind: 'clanged', at: centre })

  // The hull's update (0x49ABB9).
  const from = events.length
  wreckHulls(world, (event) => events.push(event))
  const after = events.slice(from)
  // exe: the bang at the hull (0x49AC56) and its record's command (0x49A1BA) ride `wrecked`.
  expect(after[0]).toEqual({ kind: 'wrecked', building: 9, at: centre })
  // exe: off every list — the finish and the destructor (0x49A190, 0x499F40).
  expect(hulls.standing()).toEqual([])
  expect(indoors.all()).toEqual([])
  // exe: 0x46A5B0 — put out toward the middle of the map (−x from here), 64..127 along.
  expect(indoors.inside(inside)).toBeNull()
  const step = Math.hypot(inside.position.x - centre.x, inside.position.z - centre.z)
  expect(step).toBeGreaterThanOrEqual(64)
  expect(step).toBeLessThanOrEqual(127)
  expect(inside.position.x).toBeLessThan(centre.x)
  // exe: then the blast, id 0x43, quiet (0x49ACC3), radius 0x800 and force
  // 0x5DC (lib/game/hullWreck.ts, `HULL_WRECK`).
  expect(after).toContainEqual({ kind: 'blasted', at: centre, effect: 0x43, radius: 0x800, force: 0x5dc, quiet: true })
  // exe: forty points at the core, the pig being well inside 512 (0x49AC88).
  expect(inside.health).toBe(60)
  // …and thrown, at force 1500.
  expect(flung.get(inside.id)).toBeGreaterThan(0)
  // A pig five thousand off is out of its 2048.
  expect(outside.health).toBe(100)
  // It goes once.
  const done = events.length
  wreckHulls(world, (event) => events.push(event))
  expect(events.length).toBe(done)
})

test('#799 R2: a wrecked hull throws the same one grey streamer with its blast, its three draws next', { tag: '@nodata' }, () => {
  // One stream for the put-out and the effects, as the battle has one, and every
  // value it gave kept in order.
  const stream = seeded(7)
  const drawn: number[] = []
  const random: Random = () => {
    const value = stream()
    drawn.push(value)
    return value
  }
  // GENMUD's AM_TANK: 25 points, so one grenade at the core wrecks it.
  const { world, events, inside, centre } = field('AM_TANK', 25, random)
  burst(centre, GRENADE, world, (event) => events.push(event))
  const effects = createEffectField(random)
  let first = -1
  const from = events.length
  wreckHulls(world, (event) => {
    events.push(event)
    if (event.kind !== 'streamerThrown') return
    first = drawn.length
    effects.streamer(event.at)
  })
  const after = events.slice(from)
  // exe: objects/vehicle-wreck.md § The wreck — the bang (0x49AC56), the blast
  // (0x49ACC3) and then at 0x49ACFD the same call as a building's, effect 2, at the
  // hull's own position.
  expect(after.slice(0, 3).map((one) => one.kind)).toEqual(['wrecked', 'blasted', 'streamerThrown'])
  expect(after[2]).toEqual({ kind: 'streamerThrown', at: centre })
  expect(after.filter((one) => one.kind === 'streamerThrown')).toHaveLength(1)
  // exe: effects/streamers.md § A broken building and a wrecked hull — ONE child.
  const thrown = effects.all().filter((one) => one.streamers.length > 0)
  expect(thrown).toHaveLength(1)
  expect(thrown[0].streamers).toHaveLength(1)
  const [one] = thrown[0].streamers
  expect(one.at).toEqual(centre)
  // exe: 0x48830F — the trail in the 0x4210 grey.
  expect(one.trail).toBe(STREAMER_TRAIL)
  // exe: 0x4882C1, 0x4882D6, 0x4882EC — dx, up, dz, the three draws after the blast's.
  expect(first).toBeGreaterThanOrEqual(0)
  expect(one.lead.dx).toBe(Math.floor(drawn[first] * 0x320) - 0x190)
  expect(one.lead.dy).toBe(-(Math.floor(drawn[first + 1] * 0xc8) + 0xc8))
  expect(one.lead.dz).toBe(Math.floor(drawn[first + 2] * 0x320) - 0x190)
  // exe: the finish 0x49A190 runs after the update that made it, so the driver is
  // put out (0x46A5B0) on the three draws AFTER the streamer's.
  let next = first + 3
  const out = setOutSpot(centre, () => drawn[next++])
  expect(inside.position.x).toBeCloseTo(out.x, 6)
  expect(inside.position.z).toBeCloseTo(out.z, 6)
})

test('a round stopped in a hull takes its row whole off it, with its number and no clang', { tag: '@nodata' }, () => {
  const { hulls, events, objects, centre } = field('TANK')
  const box = boxOf(objects[0])
  const shooter = new Game({
    players: [{ name: 'B', pigNames: ['gun'] }],
    spawns: [{ x: 3000, z: -1500, heading: 0 }]
  }).players[0].pigs[0]
  shooter.holding = 6 // PISTOL
  const bullets = createBullets(
    {
      pigs: () => [shooter],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField(objects),
      mines: { tread: () => false },
      // The muzzle level with the middle of the hull's record box, which is what
      // stops a round (the gap #468), a hull's length short of it.
      pose: { boneToWorld: () => ({ x: box.x, y: (box.top + box.bottom) / 2, z: -1000 }) },
      random: () => 0.5,
      hulls
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
  // exe: 0x43832D — TakeDamage(row +0x0C, 0): the pistol's 0xA00, twenty points.
  expect(hulls.standing().map((one) => one.hull.health)).toEqual([130 * DAMAGE_UNIT])
  expect(events).toContainEqual({ kind: 'damaged', at: centre, amount: 20, structure: true })
  // The clang is the blast's contact handler's alone (0x49C744).
  expect(events.some((one) => one.kind === 'clanged')).toBe(false)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'shotLanded', hit: 'hard' }))
})
