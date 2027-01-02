// PHASE 002 (domain) — a lob meeting WATER in the battle: the skim's kick and
// the rising contact that gets none. Pure, no Electron.
//
// Read out of the exe (`weapons/fire/water-skip.md`,
// `weapons/fire/contact-speed-and-class.md` in the disasm repo): the physics
// resolves the contact with the tile's material first (0x4A8945 before
// 0x4A8955); then `Projectile::OnHitLandscape`'s water arm, for a fast and
// GRAZING contact, plays FT_MUD, makes the spray and ADDS a fifth of the
// contact's whole speed straight up (0x437e5d..0x437f0b, 0x4A9260); and for a
// RISING one jumps straight past all three to 0x437F10 (0x437e68).
//
// `lib/game/lobs.ts` is on trial.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, PLAIN_GRAVITY, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { bounceLob, lobBounce, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { terrain } from './fixture'
import { waterSounds } from './listening'

/** 19 GRENADE: kind 24, a sphere of 64 (lib/game/grenade.ts). */
const GRENADE = 19
const ROW = lobOf(GRENADE)!
/** Gravity over one of the exe's frames, units a second (`endLobFrame`). */
const FRAME_FALL = PLAIN_GRAVITY * FRAME_SECONDS
/** The water's surface met straight below a grenade's sphere of 64, as the
 * battle meets it (`levelTouch` in lib/game/lobs.ts). */
const FLAT = { normal: { x: 0, y: -1, z: 0 }, lever: { x: 0, y: lobLift(64), z: 0 } }

interface Rig {
  lobs: Lobs
  shot: Lobbed
  heard: BattleEvent[]
}

/** A battle of lobs over flat water of type 4 at height 0 with one grenade in
 * it at `place`, moving at `velocity` exe units a frame. */
function rig(place: { x: number; y: number; z: number }, velocity: { x: number; y: number }): Rig {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(
        () => 0,
        () => ({ type: TILE_WATER | 4 })
      ),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => heard.push(event)
  )
  expect(lobs.drop(GRENADE, place, 0, 0, 0)).not.toBeNull()
  const shot = lobs.all()[0]
  shot.vx = fromExeSpeed(velocity.x)
  shot.vy = fromExeSpeed(velocity.y)
  shot.vz = 0
  return { lobs, shot, heard }
}

/** Step the battle at the engine's own step through the exe's first frame. */
const firstFrame = (lobs: Lobs): void => {
  for (let step = 0; step < Math.ceil(FRAME_SECONDS / STEP_SECONDS - 1e-9); step++) lobs.update(STEP_SECONDS)
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

test('R1, R2: a grenade skimming at 200 along and 60 down is kicked up 41 and keeps its travel', { tag: '@nodata' }, () => {
  // 50 down a frame, and the frame's gravity of 10 (movement/physics.md) at its
  // end, before the contact: it meets the water at 200 along and 60 down.
  const { lobs, shot, heard } = rig({ x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  expect(fromExeSpeed(50) + FRAME_FALL).toBeCloseTo(fromExeSpeed(60), 9)
  // What the tile's response alone leaves of that contact: the grenade's
  // 0.30/0.80 times water's 0.90/0.10 (type 4), resolved before the handler
  // (0x4A8945 before 0x4A8955; static-contact-response.md, 0x414010).
  const responded: Lobbed = { ...shot, vx: fromExeSpeed(200), vy: fromExeSpeed(60), spin: { x: 0, y: 0, z: 0 } }
  bounceLob(responded, FLAT, 4, lobBounce(ROW))
  firstFrame(lobs)
  expect(count(heard, 'skimmed')).toBe(1)
  // exe: 0x437E5D — FT_MUD, and no other sound of the water (#1252).
  expect(waterSounds(heard)).toEqual(['FT_MUD'])
  // R1 — exe: weapons/fire/water-skip.md, 0x437ed6..0x437f0b: 208.8 in all,
  // `ftol` 208, divided by five as integers, 41 — ADDED up (Y-down here).
  expect(shot.vy).toBeCloseTo(responded.vy - fromExeSpeed(41), 6)
  // R2 — exe: 0x4A9260 adds (0x4A9386..0x4A939E): the travel along the surface
  // is what the response left, with no fifth taken for the kick.
  expect(shot.vx).toBeCloseTo(responded.vx, 6)
  expect(shot.vz).toBe(0)
})

test('R3: a grenade meeting water while RISING gets no sound, no spray and no kick', { tag: '@nodata' }, () => {
  // exe: weapons/fire/contact-speed-and-class.md, 0x437e68 — a contact whose
  // class is 2 (vy up, 0x407772) jumps straight to 0x437F10. Under the surface
  // and climbing 50 a frame at 400 along, it is still under at the frame's end,
  // and meets the water at 400 along and 40 up: fast in all, flat, rising.
  const { lobs, shot, heard } = rig({ x: 0, y: 200, z: 0 }, { x: 400, y: -50 })
  firstFrame(lobs)
  expect(count(heard, 'skimmed')).toBe(0)
  expect(count(heard, 'doused')).toBe(0)
  // exe: 0x437E68 — past every sound of the water's (#1252).
  expect(waterSounds(heard)).toEqual([])
  expect(shot.doused).toBe(false)
  // No kick of 80 (a fifth of its 402): the climb is the arrival's, and the
  // response does nothing to a contact already leaving (0x4141F4..0x414203).
  expect(shot.vy).toBeCloseTo(fromExeSpeed(-50) + FRAME_FALL, 6)
  expect(shot.vx).toBeCloseTo(fromExeSpeed(400), 6)
})

test('R3: rising STEEP it is not doused either — the plunge is the only class that douses', { tag: '@nodata' }, () => {
  // exe: 0x437c92 douses class 0 alone, and a rising contact is class 2 however
  // steep (0x407772 tests vy against 0.0 first), so it reaches 0x437e68 and
  // goes straight on to 0x437F10.
  const { lobs, shot, heard } = rig({ x: 0, y: 900, z: 0 }, { x: 100, y: -310 })
  firstFrame(lobs)
  expect(count(heard, 'doused')).toBe(0)
  expect(count(heard, 'skimmed')).toBe(0)
  expect(shot.doused).toBe(false)
  expect(shot.vy).toBeCloseTo(fromExeSpeed(-310) + FRAME_FALL, 6)
})
