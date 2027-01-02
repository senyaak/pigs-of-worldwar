// PHASE 002 (domain) — an explosion throws a laid TNT or skill 38's charge
// lying still, which is stilled again where it comes down; it never moves the
// plain MINE. Pure, no Electron: real lobs and mines over a fixture terrain.
//
// The reading is in the disasm repo: `weapons/laid-charge-rest.md` § After it
// rests, and `weapons/fire/blast-push-projectile.md` § A resting AP MINE, TNT
// or skill 38's charge and § A thrown charge coming down on water — whose
// worked flights (its script, `blast-push-projectile.py` § 7 b) are the
// numbers the whole flights below are held to.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import { PROJECTILE_MASS } from '../src/lib/game/blastSweep'
import type { Sweep } from '../src/lib/game/blastSweep'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { LAID_CHARGE } from '../src/lib/game/gauge'
import { MINE_LAYER } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { chargeHalfHeight } from '../src/lib/game/laidCharge'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { NO_POSE } from '../src/lib/game/pose'
import { lobPose } from '../src/lib/game/projectilePose'
import { SKILL } from '../src/lib/game/skills'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { waterSounds } from './listening'
import { NO_SHELLS } from './mineWorld'

const TNT = SKILL.TNT
/** Skill 38, kind 52: TNT's taller twin. */
const SUPER_TNT = 38

/** The blasts, as their rows give them (`weapons/fire/blast-push-projectile.md`
 * § The push, the rows table): a GRENADE's, kind 24, R 1024 and F 2600; TNT's,
 * kind 53, R 2048 and F 5200. 0x54 and 0x59 are combat ids that push
 * (0x489493..0x4894C9, 0x40A30E). */
const GRENADE_BLAST = { effect: LOB_EFFECT_ID, radius: 1024, force: 2600 }
const TNT_BLAST = { effect: 0x59, radius: 2048, force: 5200 }

/** The exe's own heights over the ground of what goes off and of what lies
 * there (`weapons/fire/blast-push-projectile.md` § Where the blast is
 * centred): a grenade lying on the ground bursts 63 up; a laid charge's
 * centre is its seat, b = 64 for TNT, 96 for skill 38's. Game space, Y-down. */
const GRENADE_BURST_UP = 63
const TNT_CENTRE_UP = 64

const pigAt = (at: Point, id: number, heading = 0): Pig =>
  ({
    id,
    name: 'SAPPER',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { ...at },
    body: NO_BODY,
    heading,
    pigClass: 5,
    record: 5,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Field {
  lobs: Lobs
  query: TerrainQuery
  heard: BattleEvent[]
}

/** Real lobs over real mines on flat ground at 0, every tile whose low corner
 * is at or past `wetFromZ` water. */
function field(wetFromZ = Infinity): Field {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const query = terrain(
    () => 0,
    (_x, z) => (z >= wetFromZ ? { type: TILE_WATER | 4 } : {})
  )
  const shared = {
    pigs: () => [],
    targets: [],
    present: () => true,
    training: false,
    query,
    pose: NO_POSE,
    random: () => 0
  }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const lobs = createLobs({ ...shared, obstacles: new ObstacleField([]), mines }, emit)
  return { lobs, query, heard }
}

/** One of the exe's frames. */
const frame = (lobs: Lobs): void => lobs.update(FRAME_SECONDS)

/** A pig at (1000, 0, 1000) facing +z lays `skill`, and the charge lies still
 * where it came down. */
function laidAtRest(lobs: Lobs, skill: number): Lobbed {
  const layer = pigAt({ x: 1000, y: 0, z: 1000 }, 1)
  layer.holding = skill
  expect(lobs.plant(layer, LAID_CHARGE)).toBe(true)
  const charge = lobs.all()[0]
  for (let i = 0; i < 25 && !charge.resting; i++) frame(lobs)
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeCloseTo(0, 9)
  return charge
}

/** Frames until a thrown charge lies still again: at most `limit`. */
function flight(lobs: Lobs, charge: Lobbed, limit = 200): number {
  let frames = 0
  while (!charge.resting && !charge.doused && frames < limit) {
    frame(lobs)
    frames++
  }
  return frames
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

/** A units-a-second velocity as the exe's distance a frame. */
const perFrame = (perSecond: number): number => perSecond * FRAME_SECONDS

test('R1: a GRENADE bursting 512 from a resting TNT throws it, and it lies stilled where it comes down', { tag: '@nodata' }, () => {
  const { lobs, heard } = field()
  const charge = laidAtRest(lobs, TNT)
  const lay = { x: charge.x, z: charge.z }
  const fuse = charge.fuse
  // Level with the charge's centre, 512 to its −z side.
  const centreY = charge.y - chargeHalfHeight(53)
  lobs.blasted({ ...GRENADE_BLAST, at: { x: lay.x, y: centreY, z: lay.z - 512 } })
  // exe: weapons/fire/phantom-sweep.md, 0x40A500; weapons/laid-charge-rest.md,
  // 0x40A2FA — woken and pushed: M = F·(1 − 3d/4R) = 2600·(1 − 3·512/4096),
  // over the mass 30 (0x4321D7), along the line from the burst, and up by 2M
  // whatever the side (0x40A82A..0x40A83A). Y-down: up is −y.
  const strength = 2600 * (1 - (3 * 512) / 4096)
  expect(charge.resting).toBe(false)
  expect(perFrame(charge.vz)).toBeCloseTo(strength / 30, 9)
  expect(perFrame(charge.vx)).toBeCloseTo(0, 9)
  expect(perFrame(charge.vy)).toBeCloseTo((-2 * strength) / 30, 9)
  expect(PROJECTILE_MASS).toBe(30)
  // exe: 0x410DE0 — each frame p += v, then v.y −= 10; from its seat it is
  // back at the ground on the frame its height first drops to it or under.
  let up = 0
  let vy = (2 * strength) / 30
  let frames = 0
  while (frames === 0 || up > 0) {
    up += vy
    vy -= 10
    frames++
  }
  expect(frames).toBe(23)
  const flown = flight(lobs, charge)
  expect(flown).toBe(frames)
  // exe: 0x437FA5..0x438048 — stilled where it came down, seated on the ground
  // there; slot +0x48 (0, 0, 0) leaves it unturned.
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeCloseTo(0, 9)
  expect(charge.x).toBeCloseTo(lay.x, 6)
  expect(charge.z - lay.z).toBeCloseTo(frames * (strength / 30), 6)
  expect([charge.vx, charge.vy, charge.vz].map(Math.abs)).toEqual([0, 0, 0])
  expect(lobPose(charge)).toEqual({ pitch: 0, yaw: 0 })
  // exe: weapons/laid-charge-rest.md § After it rests — its state and timer are
  // not touched: the countdown ran on through the flight, and nothing went off.
  expect(charge.fuse).toBeCloseTo(fuse - frames * FRAME_SECONDS, 9)
  expect(count(heard, 'blasted')).toBe(0)
  expect(lobs.all()).toEqual([charge])
  // …and it lies there again: off the world's list, nothing moves it.
  const lies = { x: charge.x, y: charge.y, z: charge.z }
  for (let i = 0; i < 10; i++) frame(lobs)
  expect({ x: charge.x, y: charge.y, z: charge.z }).toEqual(lies)
})

test('R1: a TNT throws a resting TNT 512 away the exe’s 58 frames and 8164 units', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const charge = laidAtRest(lobs, TNT)
  const lay = { x: charge.x, z: charge.z }
  // A TNT at rest bursts at its own centre, 64 up — level with this one's.
  expect(chargeHalfHeight(53)).toBe(TNT_CENTRE_UP)
  lobs.blasted({ ...TNT_BLAST, at: { x: lay.x, y: -TNT_CENTRE_UP, z: lay.z - 512 } })
  // exe: weapons/fire/blast-push-projectile.md § A resting AP MINE, TNT or
  // skill 38's charge, the table (blast-push-projectile.py § 7 b): TNT on TNT
  // at 512, Δv 140.8 across and 281.7 up, back at the ground after 58 frames,
  // 8164 away — the exe's push goes through a table inverse square root
  // (0x40A6C1), so its across is a hair under the formula's.
  expect(perFrame(charge.vz)).toBeCloseTo(140.8, 1)
  expect(perFrame(-charge.vy)).toBeCloseTo(281.7, 1)
  expect(flight(lobs, charge)).toBe(58)
  expect(charge.resting).toBe(true)
  expect(Math.abs(charge.z - lay.z - 8164)).toBeLessThan(8164 * 1e-3)
})

test('R1: a GRENADE lying 256 from a skill 38 charge throws it the exe’s 30 frames and 2092 units', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const charge = laidAtRest(lobs, SUPER_TNT)
  const lay = { x: charge.x, z: charge.z }
  // exe: weapons/laid-charge-rest.md § Born with its box in the ground — b = 96
  // for kind 52 (0x432296, halved by 0x405650).
  expect(chargeHalfHeight(52)).toBe(96)
  // A grenade lying on the ground bursts 63 up, 256 to the charge's −z side.
  lobs.blasted({ ...GRENADE_BLAST, at: { x: lay.x, y: -GRENADE_BURST_UP, z: lay.z - 256 } })
  // exe: weapons/fire/blast-push-projectile.md, the table (§ 7 b): GRENADE on
  // skill 38's at 256, Δv 69.7 across and 140.6 up, 30 frames, 2092 away.
  expect(perFrame(charge.vz)).toBeCloseTo(69.7, 1)
  expect(perFrame(-charge.vy)).toBeCloseTo(140.6, 1)
  expect(flight(lobs, charge)).toBe(30)
  expect(charge.resting).toBe(true)
  expect(Math.abs(charge.z - lay.z - 2092)).toBeLessThan(2)
})

test('R1: a thrown charge flies as level as it lay', { tag: '@nodata' }, () => {
  const { lobs } = field()
  // Laid facing well off the map's own axes, so its pose in the air was not
  // none.
  const layer = pigAt({ x: 1000, y: 0, z: 1000 }, 1, 2.5)
  layer.holding = TNT
  expect(lobs.plant(layer, LAID_CHARGE)).toBe(true)
  const charge = lobs.all()[0]
  expect(lobPose(charge).yaw).not.toBe(0)
  while (!charge.resting) frame(lobs)
  lobs.blasted({ ...GRENADE_BLAST, at: { x: charge.x, y: -TNT_CENTRE_UP, z: charge.z - 512 } })
  frame(lobs)
  // exe: the landing set its turn to none (slot +0x48 with (0, 0, 0),
  // 0x437FBD), and the blast's push adds no spin to a projectile (0x40A3B8,
  // weapons/fire/blast-push-projectile.md § The push): nothing turns it back.
  expect(charge.resting).toBe(false)
  expect(lobPose(charge)).toEqual({ pitch: 0, yaw: 0 })
})

test('R1: a charge thrown onto water plunges, is doused and never goes off', { tag: '@nodata' }, () => {
  // Dry where it lies, water from 2048 on: the throw below brings it down
  // about 1245 along +z of 1181.
  const { lobs, query, heard } = field(2048)
  const charge = laidAtRest(lobs, TNT)
  expect(query.isWater(charge.x, charge.z)).toBe(false)
  lobs.blasted({ ...GRENADE_BLAST, at: { x: charge.x, y: -TNT_CENTRE_UP, z: charge.z - 512 } })
  flight(lobs, charge)
  expect(charge.doused).toBe(true)
  expect(query.isWater(charge.x, charge.z)).toBe(true)
  // exe: weapons/fire/blast-push-projectile.md § A thrown charge coming down
  // on water — it comes down steeper than it travels, a plunging contact
  // (class 0, 0x407772), which the water arm douses whatever its speed
  // (0x437C92 → 0x437CCE): the splash, 25 frames of sinking, and a destructor
  // that skips the blast (0x4328C1 → 0x4357F9). Past the whole fuse:
  for (let i = 0; i < 250; i++) frame(lobs)
  expect(count(heard, 'doused')).toBe(1)
  // exe: 0x437CF3 — FT_WATER, and no other sound of the contact (#1252).
  expect(waterSounds(heard)).toEqual(['FT_WATER'])
  expect(count(heard, 'skimmed')).toBe(0)
  expect(count(heard, 'blasted')).toBe(0)
  expect(lobs.all()).toHaveLength(0)
})

test('R1: a charge coming down on water flat and fast skims and is stilled on it', { tag: '@nodata' }, () => {
  const { lobs, query, heard } = field(-Infinity)
  // A TNT just over the water, moving along at 300 a frame and not down.
  const made = lobs.drop(TNT, { x: 1000, y: -1, z: 1000 }, 0, 0, 0)
  if (made === null) throw new Error('TNT has no row')
  made.vz = fromExeSpeed(300)
  // Its first frame ends with it still over the surface, falling 10 a frame;
  // the second takes it to the water.
  expect(flight(lobs, made, 3)).toBe(2)
  // exe: weapons/fire/blast-push-projectile.md § A thrown charge coming down
  // on water — grazing (vy² < vh², 0x407772) at 150 or more (0x437C8C) it
  // skims (0x437E5D), then falls through 0x437F10 into the landing code,
  // which stills kinds 52 and 53 at 0x437FA5 and seats it on the water's
  // surface, the ground there: it is not doused, and it does not fly on.
  expect(count(heard, 'skimmed')).toBe(1)
  expect(made.doused).toBe(false)
  expect(made.resting).toBe(true)
  expect([made.vx, made.vy, made.vz].map(Math.abs)).toEqual([0, 0, 0])
  expect(made.y).toBe(query.surface(made.x, made.z))
  const lies = made.z
  frame(lobs)
  expect(made.z).toBe(lies)
})

test('R2: the same blast 512 from a plain MINE does not move it', { tag: '@nodata' }, () => {
  const { lobs } = field()
  // The MINE SHELL's mine, kind 38 — the plain MINE's row, the one 35 lays
  // (lib/game/grenade.ts, `MINE_LAYER`) — lying still.
  const mine = lobs.drop(MINE_LAYER, { x: 1000, y: 0, z: 1000 }, 0, 0, 0)
  if (mine === null) throw new Error('the MINE has no row')
  mine.resting = true
  lobs.blasted({ ...GRENADE_BLAST, at: { x: 1000, y: -32, z: 1000 - 512 } })
  // exe: weapons/laid-charge-rest.md § After it rests — kind 38 carries bit 1
  // of `[body+0x44]` from 0x432307, which the sweep skips (0x40A11B): no
  // blast ever finds it.
  expect(mine.resting).toBe(true)
  expect([mine.vx, mine.vy, mine.vz].map(Math.abs)).toEqual([0, 0, 0])
})
