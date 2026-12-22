// PHASE 002 (domain) — WHERE A PROJECTILE'S BLAST STANDS: on its own centre,
// each coordinate cut to a whole number, never on the ground under it. Pure,
// no Electron. #673.
//
// The source is `weapons/fire/blast-push-projectile.md` § Where the blast is
// centred, in the disasm repo: `Projectile::Detonate` 0x4327E0 stores the
// body's position, each axis cut toward zero by 0x4AE390, as three words of
// its frame (0x432862, 0x432889, 0x4328A8), and every effect it builds — the
// picture and the phantom that hurts and throws — is placed on those words
// and on nothing else; no arm moves them. Where the centre is over the ground
// is the projectile's collider's: a grenade's sphere of 64 sits 63 over its
// lob's place (lib/game/lobFlight.ts), a laid charge's box half its height
// over its underside (lib/game/laidCharge.ts), a contact round's box on its
// place.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { blastThrow } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { blastFalloff, blastRadius, blastRange, lobOf } from '../src/lib/game/grenade'
import type { Lob, Lobbed } from '../src/lib/game/grenade'
import { chargeHalfHeight } from '../src/lib/game/laidCharge'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { SKILL } from '../src/lib/game/skills'
import { fromExeY, toExeY } from '../src/lib/game/terrain'
import type { Velocity } from '../src/lib/game/tumble'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

/** A row the spec cannot do without. */
const rowOf = (skill: number): Lob => {
  const row = lobOf(skill)
  if (row === null) throw new Error(`skill ${skill} has no row`)
  return row
}

/** How far a grenade's centre sits over its lob's place: its sphere of 64
 * seated one under its radius (0x40ABFF..0x40AC2B, lib/game/lobFlight.ts). */
const GRENADE_LIFT = 63

/** A height made whole as the exe makes it: in its own space, toward zero. */
const wholeY = (y: number): number => fromExeY(Math.trunc(toExeY(y)))

const pigAt = (x: number, z: number, id: number): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 150,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Field {
  lobs: Lobs
  heard: BattleEvent[]
  thrown: Velocity[]
}

/** Real lobs over flat ground at 0, with these pigs and nothing else. */
function field(pigs: Pig[] = []): Field {
  const heard: BattleEvent[] = []
  const thrown: Velocity[] = []
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0,
      fling: (_pig, velocity) => void thrown.push(velocity)
    },
    (event) => void heard.push(event)
  )
  return { lobs, heard, thrown }
}

const blasts = (heard: readonly BattleEvent[]): Point[] =>
  heard.flatMap((event) => (event.kind === 'blasted' ? [event.at] : []))

/** `skill` let go at `place` with no speed, its fuse set to run out half
 * way through the next frame: it has not moved by then (a frame moves by the
 * velocity it began with, 0x410EAD), so it goes off where it was let go. */
function goesOffAt(lobs: Lobs, skill: number, place: Point): Lobbed {
  const shot = lobs.drop(skill, place, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} has no row`)
  shot.fuse = FRAME_SECONDS / 2
  lobs.update(FRAME_SECONDS)
  return shot
}

test('R1: a grenade going off in the air bursts on its own centre, made whole', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  // Its place a thousand over the ground, off the whole numbers on every axis.
  goesOffAt(lobs, SKILL.GRENADE, { x: 100.7, y: -1000.3, z: -50.6 })
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: 0x432862..0x4328A8 — the body's position, each axis cut toward zero
  // by 0x4AE390 (0x43285B, 0x43287F, 0x4328A1): x 100, z −50 …
  expect(at.x).toBe(100)
  expect(at.z).toBe(-50)
  // … and the height its sphere's centre, 63 over the place, whole in the
  // exe's own space (`weapons/fire/blast-push-projectile.md` § Where the blast
  // is centred: "every blast is centred on the exploding projectile's own
  // centre, made whole").
  expect(at.y).toBe(wholeY(-1000.3 - GRENADE_LIFT))
})

test('R1: a grenade lying on the ground bursts 63 over it, not on it', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  // Let go with its centre just over flat ground: its first frame's end seats
  // the centre 63 over it (the lift, 0x40ABFF..0x40AC2B), and it stays there
  // while its fuse runs.
  const shot = lobs.drop(SKILL.GRENADE, { x: 0, y: 0, z: 0 }, 0, 0, 0)
  if (shot === null) throw new Error('the grenade has no row')
  shot.fuse = 1.5 * FRAME_SECONDS
  lobs.update(2 * FRAME_SECONDS)
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: `weapons/fire/blast-push-projectile.md` § Where the blast is centred,
  // the table: a sphere of 64 touching flat ground goes off with its centre
  // 63 over it; the remake's lob is kept that far under its centre.
  expect(at.y).toBe(wholeY(shot.y - GRENADE_LIFT))
  expect(at.y).toBeLessThan(0)
})

test('R1: a contact round bursts on its own centre, made whole', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  // A 29 BAZOOKA round let go high over the ground on a short fuse — its box
  // is centred on its place (`weapons/fire/collider-by-kind.md`).
  goesOffAt(lobs, SKILL.BAZOOKA, { x: -300.9, y: -800.75, z: 40.2 })
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: 0x432862..0x4328A8, cut toward zero by 0x4AE390.
  expect(at).toEqual({ x: -300, y: wholeY(-800.75), z: 40 })
})

test('R1: a laid TNT bursts on its box\'s centre, half its height over the ground', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  const shot = lobs.drop(SKILL.TNT, { x: 0.6, y: -60, z: 0.4 }, 0, 0, 0)
  if (shot === null) throw new Error('TNT has no row')
  // It falls and is stilled on the ground under it (0x437FA5..0x438048).
  for (let frame = 0; frame < 100 && shot.resting !== true; frame++) lobs.update(FRAME_SECONDS)
  expect(shot.resting).toBe(true)
  expect(blasts(heard)).toHaveLength(0)
  shot.fuse = FRAME_SECONDS / 2
  lobs.update(FRAME_SECONDS)
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: `weapons/fire/blast-push-projectile.md` § Where the blast is centred,
  // the table — a laid charge at rest goes off at its seat, TNT's 64 of the
  // exe's height over the ground: its box's centre, b = 64 (0x4322A2), not its
  // underside on the ground. Made whole (0x4AE390): x 0, z 0.
  expect(at.x).toBe(0)
  expect(at.z).toBe(0)
  expect(at.y).toBe(wholeY(-chargeHalfHeight(53)))
  expect(toExeY(-at.y)).toBe(64)
})

test('R1: the medicine ball heals from its own centre too', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  goesOffAt(lobs, SKILL.MEDICINE_BALL, { x: 10.5, y: -500.2, z: 20.5 })
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: its arm 0x4331D1 is one of Detonate's effect makes, placed on the
  // frame's words like every other (`weapons/fire/blast-push-projectile.md`
  // § Where the blast is centred): its sphere's centre, made whole.
  expect(at).toEqual({ x: 10, y: wholeY(-500.2 - GRENADE_LIFT), z: 20 })
})

test('R2: a grenade bursting over a pig hurts and throws it from its centre, not from the ground under it', { tag: '@nodata' }, () => {
  const pig = pigAt(0, 0, 1)
  const { lobs, heard, thrown } = field([pig])
  const row = rowOf(SKILL.GRENADE)
  // Its place 500 across and 400 up from the pig: its centre is 63 higher,
  // 463 up, 681 from the pig, past the 512 where the damage starts falling
  // off, and still in the sphere that catches it.
  goesOffAt(lobs, SKILL.GRENADE, { x: 500, y: -400, z: 0 })
  // exe: 0x432862..0x4328A8 — the burst is the centre, and the phantom that
  // hurts and throws is put on it (0x4894DB..0x48953D).
  const burst = { x: 500, y: -463, z: 0 }
  const off = { x: pig.position.x - burst.x, y: pig.position.y - burst.y, z: pig.position.z - burst.z }
  const reach = blastRange(row)
  // exe: `weapons/fire/blast-range-and-rim.md` — the points fall off over the
  // distance from the burst and are cut to whole points (0x477C4A).
  const points = Math.trunc(blastFalloff(row.damage, Math.hypot(off.x, off.y, off.z), reach) / DAMAGE_UNIT)
  const hurt = heard.flatMap((event) => (event.kind === 'damaged' && event.pig === pig.id ? [event.amount] : []))
  expect(hurt).toEqual([points])
  // … which is not what the ground under it would have dealt.
  const fromPlace = Math.trunc(blastFalloff(row.damage, Math.hypot(500, 400), reach) / DAMAGE_UNIT)
  expect(points).not.toBe(fromPlace)
  // exe: 0x40A500, 0x40A82A — the throw runs along the bearing from the burst
  // to the body and falls off over that distance (`weapons/fire/phantom-sweep.md`).
  expect(thrown).toHaveLength(1)
  const expected = blastThrow(row.force, blastRadius(reach), off)
  expect(thrown[0].vx).toBeCloseTo(expected.vx, 9)
  expect(thrown[0].vy).toBeCloseTo(expected.vy, 9)
  expect(thrown[0].vz).toBeCloseTo(expected.vz, 9)
})

/** The mines over flat ground at 0, with no pigs. */
function minefield(heard: BattleEvent[]): ReturnType<typeof createMines> {
  return createMines(
    {
      ...NO_SHELLS,
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      random: () => 0,
      pose: NO_POSE
    },
    (event) => void heard.push(event)
  )
}

test('R1: a laid mine refused its tile goes off on its box\'s centre where it lies', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const mines = minefield(heard)
  // A MINE SHELL's mine-layer left 100 up, on top of something: the plant
  // pass refuses it, and it goes off where it lies on its own fuse
  // (lib/game/mines.ts, `bedAll`).
  expect(mines.put({ x: 7.5, y: -100, z: -7.5 }, 0)).toBe(true)
  mines.bedAll()
  for (let i = 0; i < 60 && blasts(heard).length === 0; i++) mines.update(FRAME_SECONDS)
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: its own destructor, Detonate (0x4327E0): its box's centre, 32 of the
  // exe's height over its underside (0x432226), made whole (0x4AE390).
  expect(at).toEqual({ x: 7, y: wholeY(-100 - chargeHalfHeight(38)), z: -7 })
})

test('R1: a laid mine set off bursts on its box\'s centre, not on the ground', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const mines = minefield(heard)
  // A MINE SHELL's mine-layer that came down on flat ground (kind 38).
  expect(mines.put({ x: 0.5, y: 0, z: 0.5 }, 0)).toBe(true)
  const [mine] = mines.laid()
  mines.setOff(mine)
  const [at] = blasts(heard)
  expect(at).toBeDefined()
  // exe: `weapons/fire/blast-push-projectile.md` § Where the blast is centred,
  // the table — a laid charge goes off at its seat, a mine's box 32 of the
  // exe's height over the ground (0x432226), made whole (0x4AE390).
  expect(at).toEqual({ x: 0, y: wholeY(-chargeHalfHeight(38)), z: 0 })
  expect(toExeY(-at.y)).toBe(32)
})
