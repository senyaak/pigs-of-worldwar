// PHASE 002 (domain) — the acting pig's frame-by-frame state machine,
// driven at the original's own 30 Hz against terrain built to order.
//
// The rules under test are the exe's, each with its address:
//
//   walking is KINEMATIC — `TryMove` (0x478ca0) pins the pig to the ground
//     however steep, wall tile or no wall tile; nothing about the ground
//     refuses a step
//   the wedge counter — `UpdateGroundState` (0x46fd50) counts frames the
//     pig stands in blocked ground; the pig update throws it out past 25
//     (`cmp eax,19h` at 0x46d79e) and `EjectFromWall` (0x46fbd0) launches
//     at speed 0x20, pitch 0x3b6, DOWNHILL — 0x40c090 reads the four
//     corner heights and the atan2 of that gradient is the eject bearing; only
//     a mad pig is turned to it (0x46FC85..0x46FCAB)
//   the scramble is the walk in a wall — `Pig::Walk` raises the wall bit
//     (0x46ac0a..0x46acf3, 0x46ae2c) and the run-cycle picker answers it with
//     clip 11 (0x46c49a..0x46c511); it is no property of the ground
//   a landing inside a wall never rests — the impact handler's stand-up is
//     gated on `IsBlocked` saying no; wall ground is friction 0.01,
//     restitution 0.99 (0x41564c), so the pig keeps bouncing until it is out
//   a jump is committed and refused in a wall (`TryJump` 0x46afc0)

import { test, expect } from '@playwright/test'
import { GRAVITY } from '../src/lib/game/airStep'
import {
  ANIM,
  EJECT_SPEED,
  JUMP_PUSH,
  PUSH_AFTER_STANDING,
  JUMP_RISE,
  JUMP_SPEED,
  JUMP_WINDUP,
  GET_UP,
  SWIM_SINK,
  SWIM_SPEED,
  WALL_SLOT_CAP,
  createLocomotion,
  updateLocomotion
} from '../src/lib/game/locomotion'
import type { Intent, LocomotionState } from '../src/lib/game/locomotion'
import { WALK_REQUEST, walkBackSpeed, walkSpeed } from '../src/lib/game/movement'
import { createAnim } from '../src/lib/game/anim'
import { Effort } from '../src/lib/game/exertion'
import { Game } from '../src/lib/game/game'
import { recordFor } from '../src/lib/game/classRecords'
import { GRUNT_WALK_GRANT, walkGrantFor } from '../src/lib/game/walkGrant'
import { FRAME_SECONDS, RESTITUTION_FREE, fromExeFrames, fromExeSpeed } from '../src/lib/game/ballistics'
import { EJECT_FRAMES } from '../src/lib/game/wedge'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { Side } from '../src/lib/game/sidestep'
import { LANDS_AT, UPRIGHT } from './airFixture'
import { terrain } from './fixture'

const NORTH = 0 // heading 0 is +z; forward is (sin h, cos h)

/** A state nobody drives is a grunt's: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)
const WALK_BACK_SPEED = walkBackSpeed(GRUNT_WALK_GRANT)

/** Drive the state at the original's frame rate; returns frames run. */
function run(
  state: LocomotionState,
  query: TerrainQuery,
  intent: Partial<Intent>,
  seconds: number,
  until?: (s: LocomotionState) => boolean
): number {
  const frames = Math.round(seconds / FRAME_SECONDS)
  for (let i = 0; i < frames; i++) {
    updateLocomotion(state, query, { walk: 0, turn: 0, jump: false, ...intent }, FRAME_SECONDS, NO_OBSTACLES, UPRIGHT)
    if (until?.(state)) return i + 1
  }
  return frames
}

/** Ground rising 2 world units per unit walked north of z = 1024 — a steep
 * face — with every tile on the face a whole-tile wall. */
const wallFace = (): TerrainQuery =>
  terrain(
    (_x, z) => Math.max(0, z - 1024) * 2,
    (_x, z) => (z >= 1024 ? { type: 0x80, slip: 0 } : {})
  )

/** Where to stand so that ONE step ends 32 units INSIDE the face, from the
 * stride itself: the pig's grant and `FRAME_SECONDS` both move it. */
const lipOf = (): number => 1024 - WALK_SPEED * FRAME_SECONDS + 32

test('walking is kinematic: pinned to the ground, straight, at walking speed', { tag: '@nodata' }, () => {
  const hill = terrain((_x, z) => Math.max(0, z) * 0.5)
  const s = createLocomotion(hill, 0, -400, NORTH)
  run(s, hill, { walk: 1 }, 1)
  expect(s.z).toBeCloseTo(-400 + WALK_SPEED, 0)
  expect(s.x).toBeCloseTo(0)
  // Uphill or not, the feet are ON the ground — game space is Y-down.
  expect(s.y).toBeCloseTo(hill.height(s.x, s.z))
  expect(s.airborne).toBeNull()
  expect(s.clip).toBe(ANIM.RUN)
})

/** Ground falling `degrees` toward −z (rising along +z), held inside what a
 * vertex's 16 bits can carry. */
const hillOf = (degrees: number): TerrainQuery => {
  const grade = Math.tan((degrees * Math.PI) / 180)
  return terrain((_x, z) => Math.max(-30000, Math.min(30000, z * grade)))
}

/**
 * An object's top at `top` (game Y-down) under every spot up to z = `edge`, and
 * nothing past it: the deck of a bridge, a roof, a crate's top
 * (lib/game/obstacles.ts answers the same `standOn`).
 */
const deckTo = (top: number, edge: number): Obstruction => ({
  ...NO_OBSTACLES,
  standOn: (_x, z) => (z <= edge ? top : null)
})

/** Walk `state` forward over `query` and `deck` a frame at a time, until it is
 * in the air or `frames` are up. */
function walkOn(state: LocomotionState, query: TerrainQuery, deck: Obstruction, frames: number): void {
  for (let i = 0; i < frames && state.airborne === null; i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, deck)
  }
}

// R1 (#647): a hill at any grade is walked down on the feet.
test('R1 #647: down a hill at 20° or 80° the pig stays on its feet, on the ground under it, every step', { tag: '@nodata' }, () => {
  const south = Math.PI
  for (const degrees of [20, 80]) {
    const hill = hillOf(degrees)
    const s = createLocomotion(hill, 0, 2000, south)
    for (let frame = 0; frame < 25; frame++) {
      updateLocomotion(s, hill, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
      // exe: movement/walk-off.md, 0x478B80 — the probe passes the landscape at
      // any slope; 0x46B511 — y = GetGroundY, the ground under the centre + 160:
      // the feet on the ground under the centre, every step.
      expect(s.airborne, `${degrees}°, frame ${frame}`).toBeNull()
      expect(s.y, `${degrees}°, frame ${frame}`).toBeCloseTo(hill.height(s.x, s.z), 6)
    }
    expect(s.z, `${degrees}°: a second of walking`).toBeCloseTo(2000 - WALK_SPEED, 0)
    expect(s.getUp).toBe(0)
    expect(s.clip).toBe(ANIM.RUN)
  }
})

// R2 (#647): a cliff face of the ground is walked down in one step.
test('R2 #647: off a cliff of the ground the pig is at its foot in the same frame, 504 down, not hurt', { tag: '@nodata' }, () => {
  // A face 4964 high across the tile north of z = 512: one grunt's step of 52
  // over its lip goes 504 down — the deepest single step the shipped maps hold,
  // ARTGUN's (movement/walk-off.md § Measured).
  const cliff = terrain((_x, z) => (z <= 512 ? 4964 : 0))
  const lip = createLocomotion(cliff, 0, 512, NORTH)
  expect(lip.y, 'on the top').toBeCloseTo(-4964, 6)
  updateLocomotion(lip, cliff, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  // exe: movement/walk-off.md, 0x46B52C — y written from GetGroundY in the same
  // frame, however far down; nothing in the probe arm tests the drop (0x46B57F).
  expect(lip.airborne, 'never in the air').toBeNull()
  expect(lip.z).toBeCloseTo(512 + WALK_SPEED * FRAME_SECONDS, 6)
  expect(lip.y, 'at the ground under it').toBeCloseTo(cliff.height(lip.x, lip.z), 6)
  expect(lip.y + 4964, 'down in one step').toBeCloseTo(504, 0)
  // …and never hurt: no landing for the fall damage to charge (lib/game/falling.ts
  // reads `impact`).
  expect(lip.impact).toBeNull()
  expect(lip.getUp).toBe(0)
})

// R1 (#388): the exe's own numbers, spelled out rather than recomputed from
// the constants they came from: 64 units a frame asked for, 13/16 of it
// granted to a grunt, and the backward request clamped to -32 before that
// scale. No factor stands over them.
test('the walking speeds are the exe’s: 52 units a frame, half that back', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  // exe: movement/walk-speed.md, 0x46ad0d — 64 * 13 / 16 = 52 a frame forward
  expect(WALK_SPEED * FRAME_SECONDS).toBeCloseTo(52, 6)
  // exe: movement/walk-speed.md, 0x46aa1a — the request clamped to -32 first: 32 * 13 / 16 = 26
  expect(WALK_BACK_SPEED * FRAME_SECONDS).toBeCloseTo(26, 6)

  const s = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(s, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  // exe: movement/walk-speed.md, 0x46ad0d — one frame forward is 52, not 52 * 4/3
  expect(s.z).toBeCloseTo(52, 6)
  expect(s.clip).toBe(ANIM.RUN)

  updateLocomotion(s, flat, { walk: -1, turn: 0, jump: false }, FRAME_SECONDS)
  // exe: movement/walk-speed.md, 0x46aa1a — one frame back is 26
  expect(s.z).toBeCloseTo(52 - 26, 6)
  expect(s.clip).toBe(ANIM.WALK_BACK)

  const commando = createLocomotion(flat, 0, 0, NORTH)
  commando.walkGrant = 15
  updateLocomotion(commando, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  // exe: movement/walk-speed.md, 0x46ad0d — a commando's grant 15: 64 * 15 / 16 = 60
  expect(commando.z).toBeCloseTo(60, 6)
})

// R2 (#388): what hangs off the stride is taken off the exe's own step, with
// no scaled copy of it anywhere.
test('what hangs off the stride is the exe’s step: running jump, fall', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const runUp = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(runUp, flat, { walk: 1, turn: 0, jump: true }, FRAME_SECONDS)
  // exe: movement/jump.md, 0x46c1e7 — |nDist| / 2 + 0x30: 26 + 48 = 74 a frame straight up
  expect(-runUp.airborne!.vy * FRAME_SECONDS).toBeCloseTo(74, 6)
  const deck = deckTo(-400, 512)
  const over = createLocomotion(flat, 0, 500, NORTH, { y: -400, obstruction: deck })
  walkOn(over, flat, deck, 2)
  // exe: movement/walk-off.md, 0x46B945..0x46B959 — off an object at |nDist| * 3 / 2: 52 * 1.5 = 78 a frame
  expect(over.airborne!.vz * FRAME_SECONDS).toBeCloseTo(78, 6)
})

// R1 (#322): a pig walks at its RECORD's grant, not a grunt's. The frame's step
// is the request times the grant over 16 (0x46AD0D), forward from 64 and back
// from the -32 the clamp leaves (0x46AA1A) — spelled out per grant here.
test('a pig walks at its own grant: 13, 14 and 15 forward and back', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  for (const [grant, forward, back] of [
    // exe: movement.ts / 0x46AD0D — 64 * 13 / 16 = 52, and 32 * 13 / 16 = 26
    [13, 52, 26],
    // exe: 0x46AD0D — 64 * 14 / 16 = 56, 32 * 14 / 16 = 28
    [14, 56, 28],
    // exe: 0x46AD0D — 64 * 15 / 16 = 60, 32 * 15 / 16 = 30
    [15, 60, 30]
  ] as const) {
    const s = createLocomotion(flat, 0, 0, NORTH)
    s.walkGrant = grant
    updateLocomotion(s, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
    expect(s.z, `grant ${grant} forward`).toBeCloseTo(forward, 6)
    updateLocomotion(s, flat, { walk: -1, turn: 0, jump: false }, FRAME_SECONDS)
    // exe: movement/walk-speed.md, 0x46aa1a — half its own forward request, scaled by its own grant
    expect(s.z, `grant ${grant} back`).toBeCloseTo(forward - back, 6)
    expect(walkBackSpeed(grant) * 2).toBeCloseTo(walkSpeed(grant), 6)
  }
})

test('a campaign COMMANDO covers 15/13 of a grunt’s ground in the same time', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const ground = (pigClass: number): number => {
    const s = createLocomotion(flat, 0, 0, NORTH)
    // The driver's write: the record's grant (lib/game/battle/driving.ts).
    s.walkGrant = walkGrantFor(recordFor(pigClass, 1))
    run(s, flat, { walk: 1 }, 1)
    return s.z
  }
  // exe: skills/class-records.md, 0x466AE8 — one player, the class's own grant: 15 against 13
  expect(ground(4) / ground(0)).toBeCloseTo(15 / 13, 6)
})

test('a two-player GRUNT walks at 13, a medic-family pig at 15', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const frame = (pigClass: number): number => {
    const s = createLocomotion(flat, 0, 0, NORTH)
    s.walkGrant = walkGrantFor(recordFor(pigClass, 2))
    updateLocomotion(s, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
    return s.z
  }
  // exe: skills/class-records.md, 0x466AFF — record 17 grants 13: 64 * 13 / 16
  expect(frame(0)).toBeCloseTo(52, 6)
  // exe: 0x466AFF — record 21 (the medics, 11..13) grants 15: 64 * 15 / 16
  expect(frame(12)).toBeCloseTo(60, 6)
})

test('the swim and the wound bands are the same at any grant', { tag: '@nodata' }, () => {
  // exe: locomotion.ts SWIM_SPEED, 0x46ADE8 / 0x46AEC8 — the water cap of 16
  // swallows a 15's 60 forward and 30 back alike.
  const sea = terrain(() => 0, () => ({ type: 0x24 }))
  for (const walk of [1, -1]) {
    const s = createLocomotion(sea, 0, 0, NORTH)
    s.walkGrant = 15
    run(s, sea, { walk }, 1)
    expect(Math.abs(s.z)).toBeCloseTo(SWIM_SPEED, 0)
  }
  // exe: 0x46AD38 — the wound scales the step the grant made, forward only
  const flat = terrain(() => 0)
  const gone = (band: 0 | 1 | 2): number => {
    const s = createLocomotion(flat, 0, 0, NORTH)
    s.walkGrant = 15
    s.wounded = band
    run(s, flat, { walk: 1 }, 1)
    return s.z
  }
  expect(gone(0)).toBeCloseTo(walkSpeed(15), 0)
  expect(gone(1) / gone(0)).toBeCloseTo(2 / 3, 2)
  expect(gone(2) / gone(0)).toBeCloseTo(1 / 3, 2)
})

test('walking up a wall wears clip 11: the wall slot, not the ground', { tag: '@nodata' }, () => {
  // exe: movement/clips.md, 0x46c49a — the wall bit jumps past the health bands
  // to 0x46c507, which makes it 11. `Pig::Walk` raises the bit on all three of
  // own point blocked (0x46acd3), ground ahead higher (0x46ac83) and walking
  // forward (0x46ace5 zeroes a backward step).
  const face = wallFace()
  const s = createLocomotion(face, 0, 1024 + 40, NORTH)
  expect(face.walkable(s.x, s.z), 'in the wall').toBe(false)
  updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.clip).toBe(ANIM.SCRAMBLE)
  // …and a wound does not reach it: the bit is tested before the bands (0x46c49e).
  const hurt = createLocomotion(face, 0, 1024 + 40, NORTH)
  hurt.wounded = 2
  updateLocomotion(hurt, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(hurt.clip).toBe(ANIM.SCRAMBLE)
})

test('type 11 is not the wall slot: no scramble on the old climbing ground', { tag: '@nodata' }, () => {
  // exe: movement/clips.md, "Not terrain type 11" — the masked type reaches the
  // swamp's poison (0x470085) and the swim (0x46ad90), never the picker. The
  // water bit is off so the bank is dry: with it, and no art to say otherwise,
  // the swamp is water and swims (unit/swampWater.spec.ts).
  const bank = terrain((_x, z) => Math.max(0, z), () => ({ type: 0x0b }))
  const s = createLocomotion(bank, 0, 200, NORTH)
  run(s, bank, {}, 0.2)
  expect(s.clip, 'standing').toBe(ANIM.IDLE)
  run(s, bank, { turn: 1 }, 0.2)
  expect(s.clip, 'turning').toBe(ANIM.TURN)
  run(s, bank, { walk: 1 }, 0.2)
  expect(s.clip, 'walking, uphill at that').toBe(ANIM.RUN)
  // A wall bit on top of the same type (0xab ships on 8 tiles; the water bit is
  // off here, as above) is what does it.
  const walled = terrain((_x, z) => Math.max(0, z), () => ({ type: 0x8b, slip: 0 }))
  const t = createLocomotion(walled, 0, 200, NORTH)
  updateLocomotion(t, walled, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(t.clip, 'the wall, not the 11').toBe(ANIM.SCRAMBLE)
})

test('in a wall with ground ahead no higher, the pig runs', { tag: '@nodata' }, () => {
  // exe: walls.md, 0x46ac83..0x46ac87 — height ahead minus height here, `jle` past
  // the slot. Walking out of a face downhill is an ordinary walk.
  const hill = terrain((_x, z) => Math.max(0, z) * 0.5, () => ({ type: 0x80, slip: 0 }))
  const down = createLocomotion(hill, 0, 1024, Math.PI)
  updateLocomotion(down, hill, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(hill.walkable(down.x, down.z), 'in the wall').toBe(false)
  expect(down.clip, 'downhill').toBe(ANIM.RUN)
  const flat = terrain(() => 0, () => ({ type: 0x80, slip: 0 }))
  const across = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(across, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(across.clip, 'on the level').toBe(ANIM.RUN)
})

test('only a forward step scrambles; backing up a wall face stands, backing down it walks', { tag: '@nodata' }, () => {
  // exe: walls.md, 0x46ace5 — a backward step in that branch is zeroed, and a
  // zero step leaves at 0x46ae14 with no bit raised and no slot written: the pig
  // stands. Backing uphill: south of the pig is the higher side of this face, and
  // the probe goes the request's own way, 32 behind (0x46aa1a, 0x46ab37).
  const rising = terrain((_x, z) => Math.max(0, -z) * 2, () => ({ type: 0x80, slip: 0 }))
  const back = createLocomotion(rising, 0, -400, NORTH)
  run(back, rising, { walk: -1 }, 0.4)
  expect(back.z, 'backing uphill does not move').toBe(-400)
  expect(back.clip, 'backing uphill stands').toBe(ANIM.IDLE)
  expect(back.effort, 'no bit raised').toBe(Effort.Still)
  // A turn on top of it is the turn on the spot it would be with no walk at all.
  updateLocomotion(back, rising, { walk: -1, turn: 1, jump: false }, FRAME_SECONDS)
  expect(back.clip, 'backing uphill, turning').toBe(ANIM.TURN)
  // …and with the higher side ahead of the pig, the probe goes down the hill it
  // is backing down: no slot, the plain backward walk (0x46af18).
  const hill = terrain((_x, z) => Math.max(0, z) * 0.5, () => ({ type: 0x80, slip: 0 }))
  const downhill = createLocomotion(hill, 0, 1024, NORTH)
  updateLocomotion(downhill, hill, { walk: -1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(downhill.clip, 'backing downhill').toBe(ANIM.WALK_BACK)
  expect(downhill.z, 'backing downhill moves').toBeCloseTo(1024 - WALK_BACK_SPEED * FRAME_SECONDS, 6)
  const face = wallFace()
  const still = createLocomotion(face, 0, 1024 + 40, NORTH)
  updateLocomotion(still, face, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
  expect(still.clip, 'standing').toBe(ANIM.IDLE)
  updateLocomotion(still, face, { walk: 0, turn: 1, jump: false }, FRAME_SECONDS)
  expect(still.clip, 'turning').toBe(ANIM.TURN)
})

test('an object ahead, or a deck underfoot, keeps a pig out of the wall slot', { tag: '@nodata' }, () => {
  const face = wallFace()
  // exe: walls.md, 0x46ac0e — 0x478b80 refuses a spot the sweep finds anything but
  // the landscape at, and the branch falls through to the plain walk.
  const box = { ...NO_OBSTACLES, blocks: () => true }
  const pressing = createLocomotion(face, 0, 1024 + 40, NORTH)
  updateLocomotion(pressing, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, box)
  expect(pressing.clip, 'a box ahead, in a wall').toBe(ANIM.RUN)
  // The same refusal on open ground is no wall at all.
  const flat = terrain(() => 0)
  const open = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(open, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, box)
  expect(open.clip, 'a box ahead, on open ground').toBe(ANIM.RUN)
  // exe: walls.md, 0x46abfd — `[pig+0x382]` says the feet are down, and 0x479b30
  // clears it for feet 32 over the landscape, which a deck is.
  const deckTop = face.height(0, 1024 + 40) - 400
  const deck = { ...NO_OBSTACLES, standOn: () => deckTop }
  const crossing = createLocomotion(face, 0, 1024 + 40, NORTH, { y: deckTop, obstruction: deck })
  updateLocomotion(crossing, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, deck)
  expect(crossing.clip, 'on a deck over a wall').toBe(ANIM.RUN)
})

test("R1 #685: a wall tile's edge refuses no step, however steep the face behind it", { tag: '@nodata' }, () => {
  // exe: movement/walls.md § A wall is a material, not a wall, 0x46B3E3..0x46B52C
  // - the walk's probe meets the landscape alone, and the pig is put on the ground
  // at the spot its whole step reaches, wall tile or not. Its own point was free,
  // so that step is in no slot (0x46acd3): a run, at the run's stride.
  const stride = WALK_SPEED * FRAME_SECONDS
  for (const grade of [0.5, 2, 8]) {
    for (const lean of [0, 0.7]) {
      const where = `grade ${grade}, lean ${lean}`
      const face = terrain(
        (_x, z) => Math.max(0, Math.min(4000, (z - 1024) * grade)),
        (_x, z) => (z >= 1024 ? { type: 0x80, slip: 0 } : {})
      )
      const s = createLocomotion(face, 0, 1024 - 1, lean)
      expect(face.walkable(s.x, s.z), 'on open ground').toBe(true)
      updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
      expect(s.x, `${where}: straight ahead`).toBeCloseTo(Math.sin(lean) * stride, 6)
      expect(s.z, `${where}: the whole step`).toBeCloseTo(1023 + Math.cos(lean) * stride, 6)
      expect(face.walkable(s.x, s.z), `${where}: in the wall`).toBe(false)
      expect(s.y, `${where}: on the ground there`).toBeCloseTo(face.height(s.x, s.z), 6)
      expect(s.airborne, `${where}: on its feet`).toBeNull()
      expect(s.clip, `${where}: running`).toBe(ANIM.RUN)
      // exe: movement/walls.md, 0x46ABFD..0x46ACF3 - the next step starts in the
      // wall with the ground ahead higher: the slot, 4 a frame along the heading
      // (0x46acee), the Scramble (0x46c49a..0x46c511) and nothing sideways.
      const { x, z } = s
      updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
      expect(s.x - x, `${where}: 4 a frame`).toBeCloseTo(Math.sin(lean) * 4, 6)
      expect(s.z - z, `${where}: 4 a frame`).toBeCloseTo(Math.cos(lean) * 4, 6)
      expect(s.clip, `${where}: scrambling`).toBe(ANIM.SCRAMBLE)
      expect(s.effort, `${where}: the slot's effort`).toBe(Effort.Hard)
    }
  }
})

test('a step in the wall slot is 4 a frame, whatever the class or the wound', { tag: '@nodata' }, () => {
  // exe: movement/walls.md, 0x46acee — `mov ebx,4` caps the step in the slot, and
  // `test al,al / jne` at 0x46ad09 jumps past the class scale (0x46ad0d) and the
  // wound (0x46ad38) for a step in it.
  const face = wallFace()
  const frames = 5
  const crawled = (grant: 13 | 15, wounded: 0 | 2): number => {
    const s = createLocomotion(face, 0, 1024 + 40, NORTH)
    s.walkGrant = grant
    s.wounded = wounded
    run(s, face, { walk: 1 }, frames * FRAME_SECONDS)
    expect(s.clip, 'in the slot').toBe(ANIM.SCRAMBLE)
    return s.z - (1024 + 40)
  }
  // exe: movement/walk-speed.md, the class table at 0x4d02e0 — 13 for a grunt, 15
  // for class 4; both crawl the same 4.
  expect(crawled(13, 0)).toBeCloseTo(4 * frames, 6)
  expect(crawled(15, 0)).toBeCloseTo(4 * frames, 6)
  // …and a pig on 10 points or under, which walks a third on open ground
  // (0x46ad3b), crawls the same 4.
  expect(crawled(13, 2)).toBeCloseTo(4 * frames, 6)
  // The computer's request (1..64, walk-speed.md, 0x492d70..0x492d81) under 4 is
  // its own: 2 of 64 is 2 a frame.
  const slow = createLocomotion(face, 0, 1024 + 40, NORTH)
  run(slow, face, { walk: 2 / WALK_REQUEST }, frames * FRAME_SECONDS)
  expect(slow.z - (1024 + 40)).toBeCloseTo(2 * frames, 6)
})

test("the Scramble's legs go by the distance: the slot's step over 4", { tag: '@nodata' }, () => {
  // exe: movement/clips.md and walk-speed.md, 0x46C55F..0x46C573 — `cursor +=
  // [pig+0x84] · step / 4` (`sar eax,2` at 0x46c570), where a frame at rate 1
  // adds `[pig+0x84]` (damage/dying-body.md, 0x440E64..0x440E71). The capped 4
  // is the clip's own rate; a step of 2 is half of it.
  const face = wallFace()
  const full = createLocomotion(face, 0, 1024 + 40, NORTH)
  updateLocomotion(full, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(full.clip).toBe(ANIM.SCRAMBLE)
  expect(full.clipRate).toBe(1)
  const slow = createLocomotion(face, 0, 1024 + 40, NORTH)
  updateLocomotion(slow, face, { walk: 2 / WALK_REQUEST, turn: 0, jump: false }, FRAME_SECONDS)
  expect(slow.clip).toBe(ANIM.SCRAMBLE)
  expect(slow.clipRate).toBe(2 / 4)
  // Every other clip keeps its own rate.
  const flat = terrain(() => 0)
  const runner = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(runner, flat, { walk: 2 / WALK_REQUEST, turn: 0, jump: false }, FRAME_SECONDS)
  expect(runner.clip).toBe(ANIM.RUN)
  expect(runner.clipRate).toBe(1)
  // …and the rate is what the cursor runs at: half a frame's worth of clip.
  const game = new Game({ players: [{ name: 'A', pigNames: ['one'] }], spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }] })
  const pig = game.players[0].pigs[0]
  const anim = createAnim([])
  anim.setClip(pig, slow.clip)
  anim.pace(pig, slow.clipRate)
  anim.update(FRAME_SECONDS)
  expect(anim.wornBy(pig).elapsed).toBeCloseTo(FRAME_SECONDS / 2, 9)
  // The pace is this frame's only: the next runs at the clip's own rate.
  anim.update(FRAME_SECONDS)
  expect(anim.wornBy(pig).elapsed).toBeCloseTo(FRAME_SECONDS * 1.5, 9)
})

test('real water swims: capped at 16 a frame, sunk below the surface', { tag: '@nodata' }, () => {
  const sea = terrain(() => 0, () => ({ type: 0x24 }))
  const s = createLocomotion(sea, 0, 0, NORTH)
  run(s, sea, { walk: 1 }, 1)
  expect(s.clip).toBe(ANIM.SWIM)
  expect(SWIM_SPEED * FRAME_SECONDS).toBeCloseTo(16, 6)
  expect(s.z).toBeCloseTo(SWIM_SPEED, 0)
  expect(s.y).toBeCloseTo(sea.height(s.x, s.z) + SWIM_SINK)
})

test('a splashdown swims from its very first frame — water is not bounced on', { tag: '@nodata' }, () => {
  // Play, 2026-08-26: "когда свин падает в воду - он должен в воде сразу
  // включать анимацию плавания. щас ждётся секунду-две." The wait was the
  // bounce loop: the settle test reads the FULL arrival speed, so a
  // blast-thrown body skimming the waterline fast and flat kept BOUNCE for
  // over a second before the swim was ever reached. The splash ends the
  // flight where it happens (lib/game/locomotion.ts, `fly`).
  const sea = terrain(() => 0, () => ({ type: 0x24 }))
  const s = createLocomotion(sea, 0, 0, NORTH)
  // A blast's toss: fast, flat, coming down onto the sheet — hypot ≈ 900/s
  // against the settle's 625/s cutoff, the exact shape that used to skip.
  s.y = SWIM_SINK - 40
  s.airborne = { vx: 800, vy: 400, vz: 0, bouncing: true, pushIn: null, counted: LANDS_AT }
  const frames = run(s, sea, {}, 1, (t) => t.airborne === null)
  // Down in the couple of frames the fall itself takes — not one bounce.
  expect(frames).toBeLessThanOrEqual(3)
  expect(s.swimming).toBe(true)
  expect(s.clip).toBe(ANIM.SWIM)
  expect(s.y).toBeCloseTo(sea.height(s.x, s.z) + SWIM_SINK)
})

test('R1 #685: a wall is climbed 4 a frame for 25 frames, then the pig is thrown out', { tag: '@nodata' }, () => {
  const face = wallFace()
  const s = createLocomotion(face, 0, lipOf(), NORTH)
  updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  const entered = s.z
  expect(entered, 'the step in is whole').toBeCloseTo(1024 + 32, 6)
  // exe: movement/walls.md, 0x46fe99 and 0x46d8a9 - the frame it steps in is the
  // first of the 26 in the wall; the 25 after it crawl at the slot's 4 (0x46acee),
  // and the count past 25 throws it out.
  for (let i = 0; i < 24; i++) updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.airborne, 'still climbing on its 25th frame').toBeNull()
  expect(s.clip, 'scrabbling').toBe(ANIM.SCRAMBLE)
  updateLocomotion(s, face, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.z - entered, 'climbed 4 a frame').toBeCloseTo(4 * 25, 6)
  expect(s.airborne?.ejected, 'thrown out, not just falling').toBe(true)
  expect(s.clip).toBe(ANIM.EJECTED)
  // Downhill is south here, and the launch is the exe's TWO impulses: 0x20
  // level along the gradient and 0x20 at 83.5°, so it is pushed out about as
  // hard as it is thrown up.
  expect(s.airborne!.vy, 'launched upward').toBeLessThan(-EJECT_SPEED * 0.9)
  expect(s.airborne!.vz, 'pushed downhill (south)').toBeLessThan(-EJECT_SPEED * 0.9)
  // **And it is NOT turned.** This spec used to assert the opposite off a
  // reading that was the remake's own; `EjectFromWall` (0x46fbd0) spends the
  // bearing on an impulse and writes no heading, and turning the pig is what
  // walked it back into the wall for another 25 frames (`002/wedge.spec.ts`).
  expect(Math.abs(s.heading - NORTH), 'the eject turned it').toBeLessThan(1e-6)
  // So holding the key takes no pig over a wall: each time back in is a step and
  // the same 25 frames' crawl, and each ends downhill.
  let highest = 0
  run(s, face, { walk: 1 }, 20, (t) => {
    if (t.airborne === null) highest = Math.max(highest, t.z)
    return false
  })
  expect(highest, 'no higher than a step and 25 crawls').toBeLessThan(1024 + WALK_SPEED * FRAME_SECONDS + 4 * 25)
})

test('R1 #537: a MAD pig thrown out of a wall faces the throw', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md § The other turns, weapons/gas.md § MADNESS —
  // `Pig::EjectFromWall` turns the pig to the bearing it throws it along
  // (vtbl+0x48, 0x46FCAB) only while the madness timer is up and the pig is
  // released (0x46FC85, 0x46FC9A); `loose` is that test, written by the
  // madness's run (lib/game/madRun.ts).
  const face = wallFace()
  const s = createLocomotion(face, 0, 1024 - 256, NORTH)
  s.loose = true
  run(s, face, { walk: 1 }, fromExeFrames(EJECT_FRAMES) + 1, (t) => t.airborne !== null)
  expect(s.airborne?.ejected, 'thrown out').toBe(true)
  // Downhill is south here: the throw's bearing, and the pig faces it — the
  // way its flight goes. Forward is (sin h, cos h).
  expect(Math.sin(s.heading), 'faces south, the throw').toBeCloseTo(0, 6)
  expect(Math.cos(s.heading), 'faces south, the throw').toBeCloseTo(-1, 6)
  expect(s.airborne!.vz, 'and it flies south').toBeLessThan(0)
})

test('R1 #537: a mad pig landing in a wall is thrown out facing the throw', { tag: '@nodata' }, () => {
  // exe: the impact handler's landing arm calls the same `Pig::EjectFromWall`
  // (0x471041..0x47104D), whose turn is the mad pig's (0x46FC85..0x46FCAB). A
  // floor tilted down to the east, all wall, and a drop of ten — a slow
  // arrival, under the 0x32 the arm tests — so the throw's bearing is east.
  const tilted = terrain((x) => -x / 64, () => ({ type: 0x80, slip: 0 }))
  const s = createLocomotion(tilted, 0, 0, NORTH)
  s.loose = true
  s.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null, hurled: true }
  s.y = tilted.height(0, 0) - 10
  run(s, tilted, {}, 1, (t) => t.airborne?.ejected === true)
  expect(s.airborne?.ejected, 'the touch-down threw it out').toBe(true)
  expect(s.airborne!.vx, 'thrown east').toBeGreaterThan(0)
  // exe: 0x46FCAB — turned to the bearing it is thrown along: east, a
  // quarter turn from the north it fell facing.
  expect(Math.sin(s.heading), 'faces east, the throw').toBeCloseTo(1, 6)
  expect(Math.cos(s.heading), 'faces east, the throw').toBeCloseTo(0, 6)
})

test('R1 #537: a sane pig landing in a wall is thrown out and keeps its facing', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md — the turn at 0x46FCAB is behind the madness's
  // test (0x46FC85..0x46FC9A); a sane pig keeps its own facing.
  const tilted = terrain((x) => -x / 64, () => ({ type: 0x80, slip: 0 }))
  const s = createLocomotion(tilted, 0, 0, NORTH)
  s.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null, hurled: true }
  s.y = tilted.height(0, 0) - 10
  run(s, tilted, {}, 1, (t) => t.airborne?.ejected === true)
  expect(s.airborne?.ejected, 'the touch-down threw it out').toBe(true)
  expect(s.heading, 'still facing north').toBe(NORTH)
})

test('R1 #537: on flat wall ground the throw is +x or -x by the triangle, and only a mad pig faces it', { tag: '@nodata' }, () => {
  // exe: movement/walls.md § The hop out, movement/eject-flat.py — on a flat
  // triangle the normal 0x40C090 leaves is (+0, 1, -0) in the one through
  // (x0 + 512, z0) and (-0, 1, +0) in the one through (x0, z0 + 512), the
  // diagonal included (0x40C25B..0x40C26A); `fpatan(-n.z, n.x)`, truncated,
  // negated and masked (0x46FC3C..0x46FC5A) makes the bearing 0 (+x) and 2048
  // (-x). The pig faced north: neither is backwards.
  const flat = terrain(() => 0, () => ({ type: 0x80, slip: 0 }))
  const thrownFrom = (x: number, z: number, mad: boolean): LocomotionState => {
    const s = createLocomotion(flat, x, z, NORTH)
    s.loose = mad
    s.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null, hurled: true }
    s.y = flat.height(x, z) - 10
    run(s, flat, {}, 1, (t) => t.airborne?.ejected === true)
    expect(s.airborne?.ejected, 'the touch-down threw it out').toBe(true)
    return s
  }
  for (const [x, z, east] of [
    [300, 100, true], // z & 511 < x & 511: bearing 0
    [100, 300, false], // z & 511 >= x & 511: bearing 2048
    [200, 200, false] // on the diagonal: 0x40C090's jge takes the triangle through C
  ] as const) {
    const where = `(${x}, ${z})`
    const sign = east ? 1 : -1
    const mad = thrownFrom(x, z, true)
    expect(Math.sign(mad.airborne!.vx), `mad ${where}: thrown ${east ? '+x' : '-x'}`).toBe(sign)
    expect(mad.airborne!.vz, `mad ${where}: nothing along z`).toBeCloseTo(0, 6)
    // exe: 0x46FCAB — a mad pig is turned to the bearing it is thrown along.
    expect(Math.sin(mad.heading), `mad ${where}: faces the throw`).toBeCloseTo(sign, 6)
    expect(Math.cos(mad.heading), `mad ${where}: faces the throw`).toBeCloseTo(0, 6)
    const sane = thrownFrom(x, z, false)
    expect(Math.sign(sane.airborne!.vx), `sane ${where}: thrown the same way`).toBe(sign)
    // exe: 0x46FC85..0x46FC9A — a sane pig keeps its own facing.
    expect(sane.heading, `sane ${where}: still facing north`).toBe(NORTH)
  }
})

test('an object is scraped along, not oscillated at: the sidestep remembers its side', { tag: '@nodata' }, () => {
  // exe: movement/sidestep.md, 0x4790d9..0x47956c - forward is refused by the
  // OBJECT, and the answer is to probe both right angles and slide 8 units a
  // frame along a clear one, remembering the side so the pig does not dither. The
  // left, tried first, runs into the wall it leans away from. Each axis of the 8 is cut to a whole number (0x44E634): 7 of 8 cos(lean).
  const flat = terrain(() => 0)
  const wide = { ...NO_OBSTACLES, blocks: (_x: number, z: number) => z >= 1024 }
  const lean = 0.3 // radians east of north
  const s = createLocomotion(flat, 0, 1024 - 10, lean)
  walkOn(s, flat, wide, 12)
  expect(s.x, 'one side, 8 a frame').toBeCloseTo(Math.trunc(8 * Math.cos(lean)) * 12, 6)
})

test('R3 #685: beside an object a wall tile is clear, as any ground is', { tag: '@nodata' }, () => {
  // exe: movement/sidestep.md, 0x479222..0x479239 and 0x479365..0x47937C - a side
  // is clear when its sweep hits nothing or the landscape alone, and no tile flag
  // is read. A box ahead, and a steep wall face on each side of the pig.
  const gully = terrain(
    (x) => Math.max(0, Math.abs(x - 256) - 256) * 4,
    (x) => (x < 0 || x >= 512 ? { type: 0x80, slip: 0 } : {})
  )
  const box = { ...NO_OBSTACLES, blocks: (_x: number, z: number) => z >= 1024 }
  for (const x of [20, 492]) {
    const s = createLocomotion(gully, x, 1024 - 10, NORTH)
    s.steps.side = x < 256 ? Side.Left : Side.Right
    updateLocomotion(s, gully, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, box)
    // Facing +z the left is -x (0x492C46, 0x46AFA8). 8 along +x and 7 along -x:
    // 0x44E620's table falls a hair short of -1 there and the product is cut.
    expect(s.x - x, `from ${x}: toward the wall on the remembered side`).toBeCloseTo(x < 256 ? -7 : 8, 6)
    expect(s.z, `from ${x}: no step forward`).toBe(1024 - 10)
  }
})

test('out of the wall, the counter forgets', { tag: '@nodata' }, () => {
  const face = wallFace()
  const s = createLocomotion(face, 0, lipOf(), NORTH)
  run(s, face, { walk: 1 }, 4 * FRAME_SECONDS)
  expect(s.wedgedFrames).toBeGreaterThan(0)
  run(s, face, { walk: -1 }, 8 * FRAME_SECONDS)
  expect(face.walkable(s.x, s.z)).toBe(true)
  expect(s.wedgedFrames).toBe(0)
})

test('R1 #238: a wedged pig is thrown out on its 26th frame in the wall, never its 25th', { tag: '@nodata' }, () => {
  // Flat ground, every tile a whole-tile wall: the pig stands in it from the start.
  const wall = terrain(
    () => 0,
    () => ({ type: 0x80, slip: 0 })
  )
  const still = { walk: 0, turn: 0, jump: false }

  // At the engine's own step, a sixtieth (lib/game/engine.ts `STEP_SECONDS`): a
  // frame is 2.4 steps (docs/facts/time.md), so the 25th frame ends on step 60
  // and the 26th on step 62.4 — the count reaches 26 on step 63.
  const stepped = createLocomotion(wall, 0, 0, NORTH)
  for (let i = 0; i < 62; i++) updateLocomotion(stepped, wall, still, STEP_SECONDS)
  // exe: movement/walls.md, 0x46d8a9..0x46d8b9 — `cmp eax,19h ; jle`: 25 is not past 25.
  expect(stepped.airborne, 'thrown out before its 26th frame was up').toBeNull()
  updateLocomotion(stepped, wall, still, STEP_SECONDS)
  // exe: 0x46d8a9..0x46d8b9 — 26 is past 25, and `Pig::EjectFromWall` throws it.
  expect(stepped.airborne?.ejected, 'not thrown out on its 26th frame').toBe(true)

  // …and a frame at a time, by the count itself.
  const framed = createLocomotion(wall, 0, 0, NORTH)
  for (let i = 0; i < 25; i++) updateLocomotion(framed, wall, still, FRAME_SECONDS)
  // exe: 0x46fe8a — one a frame; 0x46d8a9 — 25 is not past 25.
  expect(framed.wedgedFrames, 'the count after 25 frames').toBe(25)
  expect(framed.airborne, 'thrown out on its 25th frame').toBeNull()
  updateLocomotion(framed, wall, still, FRAME_SECONDS)
  expect(framed.airborne?.ejected, 'not thrown out on its 26th frame').toBe(true)
  // exe: 0x46fc92 — the eject writes the count back to 1.
  expect(framed.wedgedFrames).toBe(1)
})

test('a landing inside a wall never RESTS — the touch-down throws it out', { tag: '@nodata' }, () => {
  // A flat world that is ALL wall: nowhere to rest. The exe's impact handler
  // tests `IsBlocked && speed < 0x32` BEFORE anything else and calls
  // `Pig::EjectFromWall` on the landing frame (0x471041..0x47104D) — a
  // blocked tile is never come to rest on. Waiting for the wedge counter
  // instead was the hang play saw ("свин висит на склоне"): a knocked-back
  // pig that is not the acting one settles, its flight record is dropped
  // that same frame (lib/game/tumble.ts), and the counter never runs for it
  // again.
  const allWall = terrain(() => 0, () => ({ type: 0x80, slip: 0 }))
  const s = createLocomotion(allWall, 0, 0, NORTH)
  // Knocked back: a throw, so FLYING (lib/game/tumble.ts) — a plain fall lands
  // through `Pig::Land` instead, which rests anywhere (0x470910).
  // Down again at 49 a frame, the most the eject answers (0x471045): on a wall flat for
  // ever a harder one is kept bouncing by the kick and a frame's whole pull (0x471247,
  // 0x4166A0), and no map has such a wall.
  s.airborne = { vx: 0, vy: -fromExeSpeed(40), vz: 0, bouncing: false, pushIn: null, hurled: true }
  s.y = allWall.height(0, 0)
  let restedAcrossFrames = false
  let stoodUp = false
  let ejected = false
  const frames = Math.round(3 / FRAME_SECONDS)
  for (let i = 0; i < frames; i++) {
    updateLocomotion(s, allWall, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS, NO_OBSTACLES, UPRIGHT)
    // The settle and the eject happen inside ONE frame, so between frames the
    // pig is never seen at rest in the wall.
    if (s.airborne === null) restedAcrossFrames = true
    if (s.getUp > 0 || s.clip === ANIM.LAND) stoodUp = true
    if (s.airborne?.ejected) ejected = true
  }
  expect(restedAcrossFrames, 'it was seen at rest in the wall').toBe(false)
  expect(stoodUp, 'and never stood up inside it').toBe(false)
  expect(ejected, 'the touch-down threw it out').toBe(true)
})

test('wedged, the pig grows bouncier; free, it recovers only on landing', { tag: '@nodata' }, () => {
  const face = wallFace()
  const s = createLocomotion(face, 0, lipOf(), NORTH)
  run(s, face, { walk: 1 }, 6 * FRAME_SECONDS)
  expect(s.bounciness.restitution).toBeGreaterThan(RESTITUTION_FREE)
})

test('a jump crouches first, then leaves straight UP and pushes forward', { tag: '@nodata' }, () => {
  // The exe's launch (0x46c199) is pitch 0x400 — vertical, at |nDist|/2 +
  // 0x30 — and the forward half is a separate impulse the pig update adds
  // at a count of 3 (0x46e943). Standing still, that is 48 up
  // and then 48 out; running, 74 up and the same 48 out.
  //
  // But NOT on the frame the key is pressed. `TryJump` only starts the
  // wind-up clip, and the launch happens when its one pass runs out
  // (0x46e8e2 calls StartFalling) — so the crouch comes first and the pig
  // goes nowhere during it.
  const flat = terrain(() => 0)
  const s = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(s, flat, { walk: 0, turn: 0, jump: true }, FRAME_SECONDS)
  expect(s.airborne, 'the crouch comes first').toBeNull()
  expect(s.clip).toBe(ANIM.JUMP_START)
  expect(s.windUp).toBeGreaterThan(0)
  // Committed: driving through the wind-up moves and turns nothing.
  run(s, flat, { walk: 1, turn: 1 }, JUMP_WINDUP - 3 * FRAME_SECONDS)
  expect(s.airborne, 'still crouched').toBeNull()
  expect(s.z, 'the crouch goes nowhere').toBe(0)
  expect(s.heading, 'and turns nowhere').toBe(NORTH)

  run(s, flat, {}, JUMP_WINDUP, (t) => t.airborne !== null)
  expect(s.airborne).not.toBeNull()
  expect(s.airborne!.vy).toBeCloseTo(-JUMP_SPEED)
  expect(s.airborne!.vz, 'no forward speed out of the ground').toBe(0)
  expect(s.clip).toBe(ANIM.JUMP_MIDDLE)
  expect(s.jumpReadyIn).toBeGreaterThan(0)

  // Two more frames and it is still going straight up; the third pushes.
  run(s, flat, {}, PUSH_AFTER_STANDING - FRAME_SECONDS)
  expect(s.airborne!.vz).toBe(0)
  run(s, flat, {}, FRAME_SECONDS)
  expect(s.airborne!.vz, 'the delayed push, less one frame of bleed').toBeGreaterThan(JUMP_PUSH * 0.9)
  expect(s.airborne!.vz).toBeLessThanOrEqual(JUMP_PUSH)

  // Landing comes back to rest on open ground, and the cooldown gates the
  // next hop: not before it has run out, then freely.
  run(s, flat, {}, 3, (t) => t.airborne === null)
  expect(s.airborne).toBeNull()
  // And it gets UP: the landing hands over the clip the exe asks for there,
  // once (0x470944).
  expect(s.clip).toBe(ANIM.LAND)

  // The cooldown gates the next hop. With the wind-up in the way a refused
  // jump and an accepted one both leave `airborne` null on the frame the key
  // is pressed, so what separates them is whether the crouch STARTED.
  if (s.jumpReadyIn > 0) {
    updateLocomotion(s, flat, { walk: 0, turn: 0, jump: true }, FRAME_SECONDS)
    expect(s.windUp, 'refused while recharging').toBe(0)
  }
  run(s, flat, {}, 1)
  updateLocomotion(s, flat, { walk: 0, turn: 0, jump: true }, FRAME_SECONDS)
  expect(s.windUp, 'recharged').toBeGreaterThan(0)
  run(s, flat, {}, JUMP_WINDUP + FRAME_SECONDS, (t) => t.airborne !== null)
  expect(s.airborne, 'and left the ground').not.toBeNull()
})

test('a RUN-UP does not crouch — it leaves on the frame it is asked', { tag: '@nodata' }, () => {
  // The dispatcher branches on the step it was handed (0x46c220): forward
  // motion goes straight to StartFalling, everything else crouches. So the
  // crouch is the standing hop's, and a run-up has none.
  const flat = terrain(() => 0)
  const s = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(s, flat, { walk: 1, turn: 0, jump: true }, FRAME_SECONDS)
  expect(s.airborne, 'in the air at once').not.toBeNull()
  expect(s.windUp).toBe(0)
  expect(s.clip).toBe(ANIM.JUMP_MIDDLE)

  // Backing away is `nDist <= 0` like standing, so it crouches.
  const back = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(back, flat, { walk: -1, turn: 0, jump: true }, FRAME_SECONDS)
  expect(back.airborne).toBeNull()
  expect(back.windUp).toBeGreaterThan(0)
})

test('a running jump leaves faster, by half its walking step', { tag: '@nodata' }, () => {
  // The stride is taken when the key is pressed. It only MATTERS for the
  // crouching kinds, where by launch time the pig has been standing still
  // for the whole wind-up — a launch read off the speed at that moment would
  // always be the standing one.
  const leap = (walk: number): LocomotionState => {
    const flat = terrain(() => 0)
    const s = createLocomotion(flat, 0, 0, NORTH)
    updateLocomotion(s, flat, { walk, turn: 0, jump: true }, FRAME_SECONDS)
    // A run-up is already off the ground; only the crouching kinds need the
    // wind-up riding out, and a frame of flight would bend the launch speed.
    if (!s.airborne) run(s, flat, {}, JUMP_WINDUP + FRAME_SECONDS, (t) => t.airborne !== null)
    return s
  }
  expect(leap(1).airborne!.vy).toBeCloseTo(-(JUMP_SPEED + (WALK_SPEED / 2) * JUMP_RISE))
  expect(leap(-1).airborne!.vy).toBeCloseTo(-(JUMP_SPEED + (WALK_BACK_SPEED / 2) * JUMP_RISE))
  expect(leap(0).airborne!.vy).toBeCloseTo(-JUMP_SPEED)
})

test('the get-up plays out when a pig is left alone, and not when it is driven', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const land = (): LocomotionState => {
    const s = createLocomotion(flat, 0, 0, NORTH)
    updateLocomotion(s, flat, { walk: 0, turn: 0, jump: true }, FRAME_SECONDS)
    run(s, flat, {}, 3, (t) => t.airborne === null && t.getUp > 0)
    expect(s.airborne, 'down').toBeNull()
    return s
  }

  // Left alone it holds for one pass of the clip, and it is a COMMITTED one:
  // the renderer plays it through rather than looping it.
  const still = land()
  expect(still.clip).toBe(ANIM.LAND)
  expect(still.commit).toBe(true)
  run(still, flat, {}, GET_UP - 2 * FRAME_SECONDS)
  expect(still.clip, 'still getting up').toBe(ANIM.LAND)
  run(still, flat, {}, 2 * FRAME_SECONDS + FRAME_SECONDS)
  expect(still.getUp).toBe(0)
  expect(still.clip, 'and then it is just standing').toBe(ANIM.IDLE)
  expect(still.commit).toBe(false)

  // Driven, it is gone on the very next frame — the picker's clip request
  // overwrites the landing's outright (0x472320).
  const driven = land()
  updateLocomotion(driven, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  expect(driven.getUp).toBe(0)
  expect(driven.clip).toBe(ANIM.RUN)
  expect(driven.commit).toBe(false)
})

test('falling pulls at GRAVITY from rest and stops accelerating at the cap', { tag: '@nodata' }, () => {
  // The pig's force generator is `(320 - v)/32` a frame, not a constant: at
  // rest that is exactly the flat gravity every other body gets, and far
  // enough down it is nothing at all.
  // Game space is Y-down, so a long fall means starting far ABOVE flat
  // ground: a smaller y.
  const flat = terrain(() => 0)
  const s = createLocomotion(flat, 0, 0, NORTH)
  // A height the line does not hold this pig at (lib/game/locomotion.ts, `heightHold`).
  s.heldAtLimit = false
  s.y = -400_000
  s.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
  updateLocomotion(s, flat, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.airborne!.vy, 'the first frame is plain gravity').toBeCloseTo(GRAVITY * FRAME_SECONDS)
  run(s, flat, {}, 10)
  const terminal = s.airborne!.vy
  expect(terminal, 'well short of a constant pull for ten seconds').toBeLessThan(GRAVITY * 2)
  run(s, flat, {}, 5)
  // A coarser logic frame integrates the cap slightly differently: 3839
  // against 3831, a fifth of a percent.
  expect(s.airborne!.vy, 'settled').toBeCloseTo(terminal, -2)
  expect(s.airborne, 'still falling').not.toBeNull()
})

test('the horizontal bleeds while the fall does not', { tag: '@nodata' }, () => {
  // The force's target has no sideways part, so the same 32 frames that cap
  // the fall drag the travel to nothing — a pig thrown off a cliff stops
  // going anywhere long before it lands.
  const flat = terrain(() => 0)
  const s = createLocomotion(flat, 0, 0, NORTH)
  // A height the line does not hold this pig at (lib/game/locomotion.ts, `heightHold`).
  s.heldAtLimit = false
  s.y = -400_000
  s.airborne = { vx: 0, vy: 0, vz: 3000, bouncing: false, pushIn: null }
  // Two seconds, not one: the bleed is 32 FRAMES, and a frame is twice as
  // long as it was (ballistics.ts, FRAME_SECONDS).
  run(s, flat, {}, 2)
  expect(s.airborne!.vz).toBeLessThan(3000 * 0.5)
  expect(s.airborne!.vz).toBeGreaterThan(0)
})

test('no jump out of a wall — the ladder is closed', { tag: '@nodata' }, () => {
  const face = wallFace()
  const s = createLocomotion(face, 0, 1024 + 100, NORTH)
  expect(face.walkable(s.x, s.z)).toBe(false)
  updateLocomotion(s, face, { walk: 0, turn: 0, jump: true }, FRAME_SECONDS)
  // One frame in: far too soon for the wedge counter, so any launch here
  // could only have been the refused jump.
  expect(s.airborne).toBeNull()
})

// R3 (#647): the walk's one fall is walking off an object.
test('R3 #647: off a deck more than 32 over the ground the pig leaves level at 1.5x its step and falls', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const deck = deckTo(-400, 512)
  const s = createLocomotion(flat, 0, 500, NORTH, { y: -400, obstruction: deck })
  walkOn(s, flat, deck, 2)
  // exe: movement/walk-off.md, 0x4795B2 — the moved box 32 lower meets nothing:
  // TryMove's 2; 0x46B8E6..0x46B974 — pitch 0, the facing's bearing, speed
  // |step| × 3 / 2, StartFalling, the speed zeroed so no jump push follows.
  expect(s.airborne).not.toBeNull()
  expect(s.airborne!.vy, 'level').toBe(0)
  expect(s.airborne!.vx).toBeCloseTo(0, 6)
  expect(s.airborne!.vz).toBeCloseTo(WALK_SPEED * 1.5)
  expect(s.airborne!.pushIn, 'no jump push (0x46B96E)').toBeNull()
  expect(s.airborne!.ejected ?? false).toBe(false)
  expect(s.airborne!.hurled ?? false, 'a plain fall, not a throw').toBe(false)
  expect(s.clip).toBe(ANIM.JUMP_MIDDLE)
  // …backing off it, the bearing is the facing less half a turn (0x46B8E6..) at
  // 1.5 × the backward step.
  const back = createLocomotion(flat, 0, 500, Math.PI, { y: -400, obstruction: deck })
  for (let i = 0; i < 3 && back.airborne === null; i++) {
    updateLocomotion(back, flat, { walk: -1, turn: 0, jump: false }, FRAME_SECONDS, deck)
  }
  expect(back.airborne).not.toBeNull()
  expect(back.airborne!.vz).toBeCloseTo(WALK_BACK_SPEED * 1.5)
})

test('R3 #647: off a deck with the ground within 32 under a corner of the box, the pig steps down, not off', { tag: '@nodata' }, () => {
  // A deck 10 over flat ground: the box 32 lower meets the ground under all four
  // corners. exe: movement/walk-off.md, 0x4795BC — the landscape alone met: y =
  // GetGroundY (0x479612), return 3 — on the ground under the centre, no fall.
  const flat = terrain(() => 0)
  const low = deckTo(-10, 512)
  const s = createLocomotion(flat, 0, 500, NORTH, { y: -10, obstruction: low })
  walkOn(s, flat, low, 1)
  expect(s.airborne).toBeNull()
  expect(s.z).toBeGreaterThan(512)
  expect(s.y).toBeCloseTo(0, 6)

  // The end of a pier over rising ground: the deck 400 up to z = 600, the
  // ground climbing to 400 at z = 512. One step takes the centre to 612, where
  // the ground is 78 under the deck — but the box's two trailing corners stand
  // at 532, where it is under 32 (exe units) below. exe: 0x47956F — it is the
  // four bottom corners that are asked, not the centre.
  const bank = (rise: number): TerrainQuery => terrain((_x, z) => (z <= 512 ? rise : 0))
  const held = bank(400)
  const pier = deckTo(-400, 600)
  const onPier = createLocomotion(held, 0, 560, NORTH, { y: -400, obstruction: pier })
  walkOn(onPier, held, pier, 1)
  expect(onPier.airborne, 'a trailing corner over ground within 32').toBeNull()
  expect(onPier.y, 'on the ground under its centre').toBeCloseTo(held.height(onPier.x, onPier.z), 6)
  // …and with the bank 20 lower, the trailing corners are 34 over it too: off.
  const lower = bank(380)
  const offPier = createLocomotion(lower, 0, 560, NORTH, { y: -400, obstruction: pier })
  walkOn(offPier, lower, pier, 1)
  expect(offPier.airborne, 'every corner over ground more than 32 down').not.toBeNull()
})

test('R3 #647: past 25 frames in the air a walk-off fall becomes a flying, hurtable one', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  const fallFrom = (top: number): NonNullable<LocomotionState['impact']> => {
    const deck = deckTo(top, 512)
    const s = createLocomotion(flat, 0, 500, NORTH, { y: top, obstruction: deck })
    walkOn(s, flat, deck, 2)
    expect(s.airborne).not.toBeNull()
    for (let i = 0; i < 400 && s.impact === null; i++) {
      updateLocomotion(s, flat, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS, deck)
    }
    expect(s.impact).not.toBeNull()
    return s.impact!
  }
  // exe: movement/walk-off.md, 0x46E95D..0x46E992 (movement/falling.md) — past
  // 25 frames in the air the plain fall's flag becomes the flying one, which the
  // landing can hurt; under that it lands as a plain fall, `Pig::Land`.
  expect(fallFrom(-400).flying, 'off a deck 400 up').toBe(false)
  expect(fallFrom(-3000).flying, 'off a roof 3000 up').toBe(true)
})

test('a wound slows the stride and swaps the run cycle - the exe bands', { tag: '@nodata' }, () => {
  // Read 2026-08-24: Pig::Walk scales the forward step by absolute health
  // (0x46AD38 - over 25 pts whole, over 10 x2/3, at or under 10 x1/3) and
  // the run-cycle picker (0x46C4A5) swaps clips 0/1/2 on the same compares.
  const flat = terrain(() => 0)
  const second = 1
  const gone = (band: 0 | 1 | 2): { z: number; clip: number } => {
    const s = createLocomotion(flat, 0, 0, NORTH)
    s.wounded = band
    run(s, flat, { walk: 1 }, second)
    return { z: s.z, clip: s.clip }
  }
  const sound = gone(0)
  const hobbled = gone(1)
  const crippled = gone(2)
  expect(sound.clip).toBe(ANIM.RUN)
  expect(hobbled.clip).toBe(ANIM.RUN_WOUNDED)
  expect(crippled.clip).toBe(ANIM.RUN_HURT)
  expect(hobbled.z / sound.z).toBeCloseTo(2 / 3, 2)
  expect(crippled.z / sound.z).toBeCloseTo(1 / 3, 2)
  // Backwards is the exe's own exemption (0x46AD21 skips the health block).
  const back = createLocomotion(flat, 0, 0, NORTH)
  back.wounded = 2
  run(back, flat, { walk: -1 }, second)
  expect(-back.z).toBeCloseTo(WALK_BACK_SPEED * second, 0)
})

test('a crippled pig STANDS wounded - unless a weapon is drawn', { tag: '@nodata' }, () => {
  // The idle picker's test 8 (0x472040, health at or under ten points), and
  // its test 3 - a drawn weapon - precedes it.
  const flat = terrain(() => 0)
  const s = createLocomotion(flat, 0, 0, NORTH)
  s.wounded = 2
  run(s, flat, {}, 0.2)
  expect(s.clip).toBe(ANIM.WOUNDED)
  s.armed = true
  run(s, flat, {}, 0.2)
  expect(s.clip).toBe(ANIM.IDLE)
  // Hobbled is not crippled: the stance waits for the last band.
  s.armed = false
  s.wounded = 1
  run(s, flat, {}, 0.2)
  expect(s.clip).toBe(ANIM.IDLE)
})