// PHASE 002 (domain) — 34 HOMING MISSILE on screen: the model it flies as,
// its launch and burst sounds, and camera mode 0x0A riding it. Pure.
//
// Read in `weapons/missiles.md` (the disasm repo): the rows table, § The fire
// arms (0x47AFE6), § Destructors (0x433182 and the shared tail 0x43338A) and
// § Camera mode 0x0A (0x4A43C0, row 0x0A at 0x4D9564); and
// `weapons/fire/projectile-pose.md` for the nose. Every number asserted here
// says where it was read.

import { test, expect } from '@playwright/test'

import { PROJECTILE_MODEL, projectileModel } from '../src/lib/game/ammo'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HOMING_EFFECT_ID } from '../src/lib/game/blast'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { createHoming } from '../src/lib/game/homing'
import { homingShot } from '../src/lib/game/homingShot'
import { JET_CAMERA_MODE, JET_CEILING, JET_RANGE, JET_SWING, jetView } from '../src/lib/game/jetCamera'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { HAND_BONE } from '../src/lib/game/pose'
import { HOMING_SKILL } from '../src/lib/game/targeting'
import { TURNS_TO_FLIGHT } from '../src/lib/game/projectilePose'
import { weaponModelName } from '../src/lib/game/weapons'
import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'

const DEG = Math.PI / 180
/** 45° up in the aim's own units. */
const AIM_45 = 512

/** One pig on flat ground at the origin, facing `heading`. */
const shooter = (heading: number): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['gunner'] }],
    spawns: [{ x: 0, z: 0, heading, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

/** A homing missile over flat ground at height 0, recording what it says. */
const rig = (pig: Pig) => {
  const events: BattleEvent[] = []
  const homing = createHoming(
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      mines: { tread: () => false },
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      random: () => 0,
      pose: { boneToWorld: (one, bone, offset) => (bone === HAND_BONE ? { x: one.position.x + offset.x, y: one.position.y + offset.y, z: one.position.z + offset.z } : null) },
      shells: () => []
    },
    (event) => events.push(event)
  )
  return { homing, events, frame: () => homing.update(FRAME_SECONDS) }
}

interface Heard {
  name: string
  gain: number
  rate: number
}

/** What the battle's audio asks the bank for, for each of `events`. */
const heard = (events: readonly BattleEvent[]): Heard[] => {
  const played: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  const audio = createBattleAudio(() => bank)
  for (const event of events) audio.listen(event)
  return played
}

test('R1: it flies as WE_ROCKT, nose first, out of the launcher', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, the rows table — 34 HOMING is object id 423,
  // whose row of the name table at 0x4D9680 is `WE_ROCKT`, the mesh the 15
  // ROCKET's 434 and the 16 GUIDED's 422 name too; the hand holds model 29,
  // `rocklau`.
  expect(projectileModel(HOMING_SKILL)).toBe('WE_ROCKT')
  expect(PROJECTILE_MODEL[15]).toBe('WE_ROCKT')
  expect(PROJECTILE_MODEL[16]).toBe('WE_ROCKT')
  expect(weaponModelName(HOMING_SKILL)).toBe('rocklau')
  // exe: weapons/fire/projectile-pose.md — kind 35's row +0x26 is 1 (byte
  // 0x4C25CE): its body is turned to each frame's movement, nose first.
  expect(TURNS_TO_FLIGHT.has(35)).toBe(true)
})

test('R3: its launch is L_ROC at 100/90, its burst E_1 at 100/100', { tag: '@nodata' }, () => {
  const pig = shooter(0)
  const { homing, events, frame } = rig(pig)
  expect(homing.launch(pig, { x: 0, y: -200, z: 0 }, AIM_45, GAUGE_FULL, { x: 0, y: 0, z: 3000 })).toBe(true)
  // exe: weapons/missiles.md § The fire arms — 0x47AFE6 plays
  // Sound::Play(0x2C, 100, 90); index 44 of Audio/sfxday.srl is L_ROC.
  expect(heard(events)).toEqual([{ name: 'L_ROC', gain: 1, rate: 0.9 }])

  for (let n = 0; n < 400 && homing.live(); n++) frame()
  expect(homing.live(), 'the missile never burst').toBe(false)
  const burst = events.filter((one) => one.kind === 'blasted')
  // exe: 0x433182 — kind 35's destructor raises effect 0x49…
  expect(burst.map((one) => (one.kind === 'blasted' ? one.effect : null))).toEqual([HOMING_EFFECT_ID])
  // …and the shared tail plays Sound::Play(12 E_1, 100, 100) (0x43338A).
  expect(heard(burst)).toEqual([{ name: 'E_1', gain: 1, rate: 1 }])
})

test('R4: the camera rides it in mode 0x0A — 5000 off, 45° up, its own yaw less 512', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md § The fire arms — 0x47AFE6 hands the camera the
  // missile, 0x49EC20, in mode 0x0A; row 0x0A at 0x4D9564 is distance 5000,
  // elevation ceiling 512, column 2 3584.
  expect(JET_CAMERA_MODE).toBe(0x0a)
  expect([JET_RANGE, JET_CEILING, JET_SWING]).toEqual([5000, 512, 3584])

  const pig = shooter(30 * DEG)
  const { homing, frame } = rig(pig)
  // A target off to the side, so the seek turns the missile's yaw away from
  // the pig's heading before the view is taken.
  homing.launch(pig, { x: 0, y: -200, z: 0 }, AIM_45, GAUGE_FULL, { x: 4000, y: 0, z: -2000 })
  for (let n = 0; n < 20; n++) frame()
  const missile = homing.state().missile
  if (missile === null) throw new Error('the missile burst before the view was taken')
  expect(missile.seeking, 'still arming').toBe(true)
  // exe: 0x4A444F — for a projectile subject the handler's yaw is the
  // projectile's own [+0x94]: the missile's yaw, which is the way its
  // velocity goes on the flat. The snapshot hands the scene that as the
  // heading the ride turns by (three/battle/watch.ts).
  const shot = homingShot(missile)
  if (shot === null) throw new Error('no shot for a live missile')
  const { heading } = shot
  const flat = Math.hypot(missile.vx, missile.vz)
  expect(Math.sin(heading)).toBeCloseTo(missile.vx / flat, 3)
  expect(Math.cos(heading)).toBeCloseTo(missile.vz / flat, 3)
  expect(Math.abs(heading - 30 * DEG), 'the seek has turned it').toBeGreaterThan(10 * DEG)

  const at = { x: missile.x, y: -missile.y, z: missile.z }
  const { eye, look } = jetView(at, heading)
  // exe: 0x4A44B6..0x4A4514 — the look point is 1024 ahead of the missile
  // along that yaw (0x44E620(map, 0x400, yaw)).
  expect(Math.hypot(look.x - at.x, look.z - at.z)).toBeCloseTo(1024, 6)
  expect(look.x - at.x).toBeCloseTo(Math.sin(heading) * 1024, 6)
  // exe: row 0x0A — 5000 from the look point, height included…
  expect(Math.hypot(eye.x - look.x, eye.y - look.y, eye.z - look.z)).toBeCloseTo(5000, 6)
  // …at the elevation ceiling 512 of 4096 under the level 0x400: 45° above.
  expect(Math.asin((eye.y - look.y) / 5000) / DEG).toBeCloseTo(45, 6)
  // exe: 0x4A457F..0x4A4590 — the yaw sprung to is column 2's 3584 plus the
  // missile's own: 512 less, 45° round from straight behind it (the exe's
  // minus is this frame's plus, lib/game/jetCamera.ts `JET_SWING`).
  const facing = Math.atan2(look.x - eye.x, look.z - eye.z)
  const round = ((((facing - heading) / DEG + 540) % 360) + 360) % 360 - 180
  expect(round).toBeCloseTo(45, 6)
})
