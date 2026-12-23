// PHASE 002 (domain) — the ROLLER GRENADE after it skims off water: nine
// physics steps with no gravity, then the arc. Pure, no Electron.
//
// Read out of the exe (`weapons/fire/weightless-skim-rows.md` § The ROLLER,
// `weapons/fire/water-skip.md` in the disasm repo): the skim adds a fifth of
// the contact's speed straight up (0x437ED6..0x437F0B); a roller is never in
// state 2, so it runs on past 0x437F10 into the landing code, whose first kind
// switch sends kind 31 to 0x437F6C — gravity off (0x437F6E) and the count
// `[proj+0xB0]` zeroed (0x437F73). Kind 31's own arm of the update adds 1 to
// the count each frame (0x43632E) and gives gravity back when it is exactly 10
// (0x436334, 0x43633F). The step comes before the contacts and the updates
// after them (0x4A8945, 0x4A8955, 0x4A895A).
//
// `lib/game/lobs.ts`, `lib/game/lobFlight.ts` and `lib/game/rollerGravity.ts`
// are on trial.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, PLAIN_GRAVITY, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { bounceLob, lob, lobBounce, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { framesFlown } from '../src/lib/game/frameClock'
import { lobLift } from '../src/lib/game/lobFlight'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { GRAVITY_BACK_AT, countGravityFrame, landingDropsGravity } from '../src/lib/game/rollerGravity'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { terrain } from './fixture'

/** 22 ROLLER GRENADE: kind 31 (lib/game/grenade.ts, id 419). */
const ROLLER = 22
/** 19 GRENADE: kind 24, which skims and arcs (gravity from birth, never taken
 * off: weightless-skim-rows.md § Row by row). */
const GRENADE = 19
/** Gravity over one of the exe's frames, units a second (`endLobFrame`). */
const FRAME_FALL = PLAIN_GRAVITY * FRAME_SECONDS
/** The water's surface met straight below a sphere of 64, as the battle meets
 * it (`levelTouch` in lib/game/lobs.ts). */
const FLAT = { normal: { x: 0, y: -1, z: 0 }, lever: { x: 0, y: lobLift(64), z: 0 } }

interface Rig {
  lobs: Lobs
  shot: Lobbed
  heard: BattleEvent[]
}

/** A battle of lobs over flat water of type 4 at height 0, with one lob of
 * `skill` at `place` moving at `velocity` exe units a frame. */
function rig(skill: number, place: { x: number; y: number; z: number }, velocity: { x: number; y: number }): Rig {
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
  expect(lobs.drop(skill, place, 0, 0, 0)).not.toBeNull()
  const shot = lobs.all()[0]
  shot.vx = fromExeSpeed(velocity.x)
  shot.vy = fromExeSpeed(velocity.y)
  shot.vz = 0
  return { lobs, shot, heard }
}

/** Step the battle at the engine's own step until `shot` has flown `frames`
 * of the exe's frames. Its velocity changes only at a frame's end. */
const flyTo = (lobs: Lobs, shot: Lobbed, frames: number): void => {
  while (framesFlown(shot.age) < frames) lobs.update(STEP_SECONDS)
}

/** Its upward speed at the end of each of frames 1..`frames`, units a second
 * (Y-down, so up is negative). */
const climbs = (lobs: Lobs, shot: Lobbed, frames: number): number[] => {
  const out: number[] = []
  for (let frame = 1; frame <= frames; frame++) {
    flyTo(lobs, shot, frame)
    out.push(shot.vy)
  }
  return out
}

/** What the skim at 200 along and 60 down leaves a lob of `skill`: the tile's
 * response with the row's pair times water's (0x414010, before the handler),
 * then the kick of 41 up — 208.8 in all, `ftol` 208, a fifth as integers
 * (water-skip.md, 0x437ED6..0x437F0B). */
const afterSkim = (skill: number): number => {
  const row = lobOf(skill)!
  const responded = lob(skill, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  responded.vx = fromExeSpeed(200)
  responded.vy = fromExeSpeed(60)
  bounceLob(responded, FLAT, 4, lobBounce(row))
  return responded.vy - fromExeSpeed(41)
}

test('R1: a ROLLER that skims climbs at the kick for the nine steps after, with no gravity', { tag: '@nodata' }, () => {
  // 50 down a frame and the frame's gravity of 10 before the contact: it meets
  // the water at 200 along and 60 down at the end of frame 1, and skims.
  const { lobs, shot, heard } = rig(ROLLER, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 10)
  expect(heard.filter((one) => one.kind === 'skimmed')).toHaveLength(1)
  // exe: weapons/fire/water-skip.md, 0x437ED6..0x437F0B — a fifth of the
  // arrival's 208 up; the roller's 4/4096 pair leaves almost nothing of the
  // fall (weightless-skim-rows.md § What the contact leaves).
  const kick = afterSkim(ROLLER)
  expect(kick).toBeCloseTo(-fromExeSpeed(41), 0)
  expect(vy[0]).toBeCloseTo(kick, 6)
  // exe: weightless-skim-rows.md § The ROLLER, 0x437F6E (gravity off at the
  // skim) and 0x436334 (back only on the count of 10): the steps of frames
  // 2..10, the nine after the skim's, add no gravity.
  for (let frame = 2; frame <= 10; frame++) expect(vy[frame - 1], `frame ${frame}`).toBeCloseTo(kick, 6)
  // …so it has risen straight at the kick from the surface it skimmed at the
  // end of frame 1 (frame 11's own gravity comes only at that frame's end).
  expect(shot.y).toBeCloseTo(kick * (shot.age - FRAME_SECONDS), 3)
  expect(shot.vx).toBeGreaterThan(fromExeSpeed(199))
})

test('R2: on the tenth update gravity is back, and the ROLLER arcs', { tag: '@nodata' }, () => {
  const { lobs, shot } = rig(ROLLER, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 13)
  const kick = afterSkim(ROLLER)
  // exe: weightless-skim-rows.md § The ROLLER, 0x43632E..0x43633F — the skim's
  // own update leaves the count at 1, the update of frame 10 makes it 10 and
  // gives gravity back, so the step of frame 11 is the first with it: 10 a
  // frame squared again (0x410F12), every frame after.
  expect(vy[10]).toBeCloseTo(kick + FRAME_FALL, 6)
  expect(vy[11]).toBeCloseTo(kick + 2 * FRAME_FALL, 6)
  expect(vy[12]).toBeCloseTo(kick + 3 * FRAME_FALL, 6)
})

test('UNCHANGED: a GRENADE that skims the same way has gravity at once and arcs', { tag: '@nodata' }, () => {
  // exe: weightless-skim-rows.md § What decides it — the landing code's first
  // switch sends every kind but 31 (and the stilled ones) to 0x43804B, which
  // does nothing to gravity.
  const { lobs, shot } = rig(GRENADE, { x: 0, y: -1, z: 0 }, { x: 200, y: 50 })
  const vy = climbs(lobs, shot, 3)
  const kick = afterSkim(GRENADE)
  expect(vy[0]).toBeCloseTo(kick, 6)
  expect(vy[1]).toBeCloseTo(kick + FRAME_FALL, 6)
  expect(vy[2]).toBeCloseTo(kick + 2 * FRAME_FALL, 6)
})

test('R1: a ROLLER meeting water RISING gets no kick, but loses its gravity all the same', { tag: '@nodata' }, () => {
  // exe: water-skip.md § Which rows skip — a rising contact jumps straight to
  // 0x437F10 (0x437E70), and any state but 2 falls on into the landing code at
  // 0x437F1D, whose switch takes kind 31 to 0x437F6C (weightless-skim-rows.md).
  // Under the surface and climbing 50 a frame at 400 along, it meets the water
  // at the end of frame 1 at 400 along and 40 up.
  const { lobs, shot, heard } = rig(ROLLER, { x: 0, y: 200, z: 0 }, { x: 400, y: -50 })
  const vy = climbs(lobs, shot, 11)
  expect(heard.filter((one) => one.kind === 'skimmed')).toHaveLength(0)
  const rise = fromExeSpeed(-50) + FRAME_FALL
  for (let frame = 1; frame <= 10; frame++) expect(vy[frame - 1], `frame ${frame}`).toBeCloseTo(rise, 6)
  expect(vy[10]).toBeCloseTo(rise + FRAME_FALL, 6)
})

test('the count: back on exactly 10, restarted by a landing, and nothing for another kind', { tag: '@nodata' }, () => {
  const roller = lob(ROLLER, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  const rollerRow = lobOf(ROLLER)!
  // exe: weightless-skim-rows.md § What decides it — row +0x24 = 1, gravity
  // from birth; the constructor zeroes the count (0x432134).
  expect(roller.weightless).toBe(false)
  expect(roller.gravityCount).toBe(0)
  landingDropsGravity(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  // exe: 0x436334 — the call only when the count equals 10.
  expect(GRAVITY_BACK_AT).toBe(10)
  for (let update = 1; update < 10; update++) countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  // A second landing in the weightless steps zeroes the count again (0x437F73).
  landingDropsGravity(roller, rollerRow)
  expect(roller.gravityCount).toBe(0)
  for (let update = 1; update < 10; update++) countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(true)
  countGravityFrame(roller, rollerRow)
  expect(roller.weightless).toBe(false)
  // Past 10 the count runs on and gives nothing back twice.
  countGravityFrame(roller, rollerRow)
  expect(roller.gravityCount).toBe(11)
  // exe: 0x437F4B — every other kind's arm leaves gravity alone, and only
  // kind 31's update counts (0x436316).
  const grenade = lob(GRENADE, { x: 0, y: 0, z: 0 }, 0, 0, 0, () => 0)!
  landingDropsGravity(grenade, lobOf(GRENADE)!)
  countGravityFrame(grenade, lobOf(GRENADE)!)
  expect(grenade.weightless).toBe(false)
  expect(grenade.gravityCount).toBe(0)
})
